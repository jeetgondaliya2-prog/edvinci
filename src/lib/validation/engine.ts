import crypto from "node:crypto";
import Decimal from "decimal.js";
import type {
  AiExtractionOutput,
  DuplicateStatus,
  ExtractionConfidenceMetadata,
  FieldConfidenceDetail,
  Receipt,
  ValidationWarning,
  VerificationStatus,
} from "@/lib/types";
import { KNOWN_FRANKFURTER_CURRENCIES } from "@/lib/fx/frankfurter";

function normalizeMerchant(name: string | null | undefined): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|pvt|corp|co|gmbh|sarl|sas|plc|restaurant|cafe)\b/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeMerchantSimilarity(a: string | null, b: string | null): number {
  const na = normalizeMerchant(a);
  const nb = normalizeMerchant(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.88;

  const tokensA = new Set(na.split(" ").filter(Boolean));
  const tokensB = new Set(nb.split(" ").filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

function daysBetween(dateA: string | null, dateB: string | null): number | null {
  if (!dateA || !dateB) return null;
  const tA = Date.parse(`${dateA}T00:00:00Z`);
  const tB = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(tA) || Number.isNaN(tB)) return null;
  return Math.abs(Math.round((tA - tB) / 86_400_000));
}

export interface DuplicateMatchResult {
  duplicate_status: DuplicateStatus;
  duplicate_of_receipt_id: string | null;
  duplicate_confidence: number | null;
  reason?: string;
}

export function detectDuplicates(
  target: Pick<
    Receipt,
    | "id"
    | "file_hash"
    | "merchant_name"
    | "receipt_date"
    | "original_amount"
    | "original_currency"
    | "invoice_number"
    | "duplicate_status"
  >,
  existingReceipts: Receipt[]
): DuplicateMatchResult {
  // Respect explicit user override unless an exact binary file hash collides?
  // Even for resolved_not_duplicate, if user explicitly dismissed duplicate warning, keep resolved_not_duplicate.
  if (target.duplicate_status === "resolved_not_duplicate") {
    return {
      duplicate_status: "resolved_not_duplicate",
      duplicate_of_receipt_id: null,
      duplicate_confidence: null,
    };
  }

  const candidates = existingReceipts.filter((r) => r.id !== target.id);

  // 1. Exact SHA-256 file hash match
  if (target.file_hash) {
    const exactMatch = candidates.find(
      (c) => c.file_hash && c.file_hash === target.file_hash
    );
    if (exactMatch) {
      return {
        duplicate_status: "exact_duplicate",
        duplicate_of_receipt_id: exactMatch.id,
        duplicate_confidence: 100,
        reason: `Identical file hash (SHA-256) matching ${exactMatch.merchant_name || exactMatch.file_name}.`,
      };
    }
  }

  // 2. Fuzzy duplicate match on merchant + date + amount + currency (+ optional invoice number)
  let bestMatch: { receipt: Receipt; score: number; reasons: string[] } | null = null;

  for (const candidate of candidates) {
    let score = 0;
    const reasons: string[] = [];

    // Invoice number match (strong signal)
    if (
      target.invoice_number &&
      candidate.invoice_number &&
      target.invoice_number.trim().toLowerCase() ===
        candidate.invoice_number.trim().toLowerCase()
    ) {
      score += 35;
      reasons.push("matching invoice number");
    }

    // Amount & currency match
    if (
      target.original_amount !== null &&
      candidate.original_amount !== null &&
      target.original_currency &&
      candidate.original_currency &&
      target.original_currency.toUpperCase() ===
        candidate.original_currency.toUpperCase()
    ) {
      const diff = Math.abs(target.original_amount - candidate.original_amount);
      const tolerance = Math.max(0.01, candidate.original_amount * 0.01);
      if (diff <= 0.01) {
        score += 40;
        reasons.push("identical amount & currency");
      } else if (diff <= tolerance) {
        score += 30;
        reasons.push("near-identical amount & currency");
      }
    }

    // Merchant similarity
    const sim = computeMerchantSimilarity(target.merchant_name, candidate.merchant_name);
    if (sim >= 0.85) {
      score += 35;
      reasons.push("matching merchant");
    } else if (sim >= 0.55) {
      score += 22;
      reasons.push("similar merchant");
    }

    // Date proximity
    const dayDiff = daysBetween(target.receipt_date, candidate.receipt_date);
    if (dayDiff === 0) {
      score += 25;
      reasons.push("same receipt date");
    } else if (dayDiff === 1) {
      score += 18;
      reasons.push("dates within 1 day");
    } else if (dayDiff !== null && dayDiff <= 3) {
      score += 8;
      reasons.push("dates within 3 days");
    }

    const capped = Math.min(99, score);
    // Require at least amount+merchant or invoice+amount (>= 70) to flag likely duplicate
    if (capped >= 70 && (!bestMatch || capped > bestMatch.score)) {
      bestMatch = { receipt: candidate, score: capped, reasons };
    }
  }

  if (bestMatch) {
    return {
      duplicate_status: "likely_duplicate",
      duplicate_of_receipt_id: bestMatch.receipt.id,
      duplicate_confidence: bestMatch.score,
      reason: `Likely duplicate (${bestMatch.score}% match: ${bestMatch.reasons.join(
        ", "
      )}) of ${bestMatch.receipt.merchant_name || bestMatch.receipt.file_name}.`,
    };
  }

  return {
    duplicate_status: "none",
    duplicate_of_receipt_id: null,
    duplicate_confidence: null,
  };
}

function tierForScore(score: number): "high" | "medium" | "low" {
  if (score >= 80) return "high";
  if (score >= 55) return "medium";
  return "low";
}

function baseScoreForReadability(
  readability: "clear" | "partial" | "unreadable" | "missing"
): number {
  switch (readability) {
    case "clear":
      return 94;
    case "partial":
      return 64;
    case "unreadable":
      return 25;
    case "missing":
      return 0;
  }
}

export function computeTransparentConfidence(
  receipt: Pick<
    Receipt,
    | "merchant_name"
    | "receipt_date"
    | "original_amount"
    | "original_currency"
    | "subtotal"
    | "tax_amount"
    | "category"
    | "image_quality"
    | "line_items"
  >,
  readability?: AiExtractionOutput["field_readability"]
): ExtractionConfidenceMetadata {
  const qualityPenalty =
    receipt.image_quality === "unreadable"
      ? 55
      : receipt.image_quality === "blurry"
      ? 22
      : receipt.image_quality === "cropped"
      ? 16
      : 0;

  const r = readability ?? {
    merchant_name: receipt.merchant_name ? "clear" : "missing",
    receipt_date: receipt.receipt_date ? "clear" : "missing",
    total_amount: receipt.original_amount !== null ? "clear" : "missing",
    currency: receipt.original_currency ? "clear" : "missing",
    tax_amount: receipt.tax_amount !== null ? "clear" : "missing",
    category: receipt.category ? "clear" : "missing",
  };

  const fieldDetails: Record<string, FieldConfidenceDetail> = {};

  // 1. Merchant Name
  {
    const reasons: string[] = [];
    let score = receipt.merchant_name
      ? baseScoreForReadability(r.merchant_name === "missing" ? "clear" : r.merchant_name)
      : 0;
    if (!receipt.merchant_name) {
      reasons.push("Merchant name is missing");
    } else {
      reasons.push(`Extraction legibility: ${r.merchant_name === "missing" ? "clear" : r.merchant_name}`);
      if (receipt.merchant_name.trim().length < 2) {
        score -= 30;
        reasons.push("Merchant name unusually short");
      }
      if (qualityPenalty > 0) {
        score -= qualityPenalty;
        reasons.push(`Document quality penalty (-${qualityPenalty}: ${receipt.image_quality})`);
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.merchant_name = { score, tier: tierForScore(score), reasons };
  }

  // 2. Receipt Date
  {
    const reasons: string[] = [];
    let score = receipt.receipt_date
      ? baseScoreForReadability(r.receipt_date === "missing" ? "clear" : r.receipt_date)
      : 0;
    if (!receipt.receipt_date) {
      reasons.push("Receipt date missing or unreadable");
    } else {
      reasons.push(`Extraction legibility: ${r.receipt_date === "missing" ? "clear" : r.receipt_date}`);
      const today = new Date().toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(receipt.receipt_date)) {
        score -= 45;
        reasons.push("Invalid ISO date format");
      } else if (receipt.receipt_date > today) {
        score -= 35;
        reasons.push("Date is in the future");
      } else if (receipt.receipt_date < "2000-01-01") {
        score -= 25;
        reasons.push("Date predates year 2000");
      }
      if (qualityPenalty > 0) {
        score -= qualityPenalty;
        reasons.push(`Document quality penalty (-${qualityPenalty}: ${receipt.image_quality})`);
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.receipt_date = { score, tier: tierForScore(score), reasons };
  }

  // 3. Total Amount
  {
    const reasons: string[] = [];
    let score =
      receipt.original_amount !== null
        ? baseScoreForReadability(r.total_amount === "missing" ? "clear" : r.total_amount)
        : 0;
    if (receipt.original_amount === null) {
      reasons.push("Total amount missing or unreadable");
    } else {
      reasons.push(`Extraction legibility: ${r.total_amount === "missing" ? "clear" : r.total_amount}`);
      if (receipt.original_amount <= 0) {
        score -= 35;
        reasons.push("Amount is zero or negative");
      }
      if (receipt.subtotal !== null && receipt.tax_amount !== null) {
        const expected = new Decimal(receipt.subtotal).plus(receipt.tax_amount);
        const diff = expected.minus(receipt.original_amount).abs().toNumber();
        const tol = Math.max(0.05, receipt.original_amount * 0.01);
        if (diff <= tol) {
          score += 5;
          reasons.push("Subtotal + tax reconciles with total (+5)");
        } else {
          score -= 32;
          reasons.push(`Subtotal + tax differs from total by ${diff.toFixed(2)} (-32)`);
        }
      }
      if (qualityPenalty > 0) {
        score -= qualityPenalty;
        reasons.push(`Document quality penalty (-${qualityPenalty}: ${receipt.image_quality})`);
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.total_amount = { score, tier: tierForScore(score), reasons };
  }

  // 4. Currency
  {
    const reasons: string[] = [];
    let score = receipt.original_currency
      ? baseScoreForReadability(r.currency === "missing" ? "clear" : r.currency)
      : 0;
    if (!receipt.original_currency) {
      reasons.push("Currency could not be identified");
    } else {
      const code = receipt.original_currency.toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        score -= 50;
        reasons.push("Not a valid 3-letter ISO-4217 currency code");
      } else if (KNOWN_FRANKFURTER_CURRENCIES.has(code)) {
        score += 4;
        reasons.push(`Recognized ISO-4217 currency (${code})`);
      } else {
        score -= 12;
        reasons.push(`Currency ${code} may require custom FX rate verification`);
      }
      if (qualityPenalty > 0) {
        score -= Math.round(qualityPenalty * 0.6);
        reasons.push(`Document quality penalty (${receipt.image_quality})`);
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.currency = { score, tier: tierForScore(score), reasons };
  }

  // 5. Tax Amount
  {
    const reasons: string[] = [];
    let score = 0;
    if (receipt.tax_amount === null) {
      if (
        receipt.subtotal !== null &&
        receipt.original_amount !== null &&
        receipt.original_amount - receipt.subtotal > 0.05
      ) {
        score = 35;
        reasons.push("Tax omitted despite gap between subtotal and total");
      } else {
        score = 50;
        reasons.push("No separate tax line printed on receipt");
      }
    } else {
      score = baseScoreForReadability(r.tax_amount === "missing" ? "clear" : r.tax_amount);
      reasons.push(`Tax legibility: ${r.tax_amount === "missing" ? "clear" : r.tax_amount}`);
      if (receipt.original_amount !== null && receipt.tax_amount > receipt.original_amount) {
        score -= 50;
        reasons.push("Tax exceeds total amount (-50)");
      }
      if (qualityPenalty > 0) {
        score -= Math.round(qualityPenalty * 0.8);
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.tax_amount = { score, tier: tierForScore(score), reasons };
  }

  // 6. Category
  {
    const reasons: string[] = [];
    let score = receipt.category
      ? baseScoreForReadability(r.category === "missing" ? "clear" : r.category)
      : 0;
    if (!receipt.category) {
      reasons.push("Category unassigned");
    } else {
      reasons.push(`Categorized as ${receipt.category}`);
      if (receipt.line_items.length > 0) {
        score += 3;
        reasons.push("Supported by extracted line items (+3)");
      }
    }
    score = Math.max(0, Math.min(99, score));
    fieldDetails.category = { score, tier: tierForScore(score), reasons };
  }

  const overall = Math.round(
    fieldDetails.merchant_name.score * 0.2 +
      fieldDetails.receipt_date.score * 0.2 +
      fieldDetails.total_amount.score * 0.3 +
      fieldDetails.currency.score * 0.15 +
      fieldDetails.category.score * 0.1 +
      fieldDetails.tax_amount.score * 0.05
  );

  return {
    overall,
    merchant_name: fieldDetails.merchant_name.score,
    receipt_date: fieldDetails.receipt_date.score,
    total_amount: fieldDetails.total_amount.score,
    currency: fieldDetails.currency.score,
    tax_amount: fieldDetails.tax_amount.score,
    category: fieldDetails.category.score,
    methodology:
      "Deterministic score derived from field legibility, document quality checks, mathematical reconciliation (subtotal + tax = total), and ISO currency/date validation.",
    field_details: fieldDetails,
  };
}

export function validateReceiptRecord(
  receipt: Receipt,
  allReceipts: Receipt[],
  aiWarnings: string[] = []
): {
  warnings: ValidationWarning[];
  duplicate: DuplicateMatchResult;
  verification_status: VerificationStatus;
  processing_status: Receipt["processing_status"];
} {
  const prev = receipt.warnings ?? [];
  const warnings: ValidationWarning[] = [];

  const pushWarning = (
    code: string,
    severity: ValidationWarning["severity"],
    message: string,
    detail: string,
    field?: string
  ) => {
    const existing = prev.find((w) => w.code === code);
    warnings.push({
      id: existing?.id ?? crypto.randomUUID(),
      code,
      severity,
      field,
      message,
      detail,
      resolved: existing?.resolved ?? false,
      resolved_at: existing?.resolved_at ?? null,
      resolution_note: existing?.resolution_note ?? null,
    });
  };

  // 1. Duplicate check
  const duplicate = detectDuplicates(receipt, allReceipts);
  if (duplicate.duplicate_status === "exact_duplicate") {
    pushWarning(
      "EXACT_DUPLICATE",
      "critical",
      "Exact duplicate receipt detected",
      duplicate.reason || "Binary SHA-256 hash matches another uploaded receipt.",
      "file_hash"
    );
  } else if (duplicate.duplicate_status === "likely_duplicate") {
    pushWarning(
      "LIKELY_DUPLICATE",
      "needs_review",
      `Possible duplicate receipt (${duplicate.duplicate_confidence}% confidence)`,
      duplicate.reason || "Matches merchant, date, and amount of another receipt.",
      "merchant_name"
    );
  }

  // 2. Unreadable / blurry / cropped document
  if (receipt.image_quality === "unreadable") {
    pushWarning(
      "UNREADABLE_DOCUMENT",
      "critical",
      "Document is unreadable",
      "Image/PDF is too blurry, dark, or damaged to extract reliable figures. Please re-upload or enter fields manually.",
      "image_quality"
    );
  } else if (receipt.image_quality === "blurry" || receipt.image_quality === "cropped") {
    pushWarning(
      "POOR_IMAGE_QUALITY",
      "needs_review",
      `Receipt image is ${receipt.image_quality}`,
      `Document was flagged as ${receipt.image_quality}. Verify extracted numbers against the original file.`,
      "image_quality"
    );
  }

  // 3. Missing merchant
  if (!receipt.merchant_name || receipt.merchant_name.trim().length === 0) {
    pushWarning(
      "MISSING_MERCHANT",
      "critical",
      "Missing merchant name",
      "Merchant name could not be extracted. Add the vendor or merchant name before finalizing.",
      "merchant_name"
    );
  }

  // 4. Missing or invalid date
  const today = new Date().toISOString().slice(0, 10);
  if (!receipt.receipt_date) {
    pushWarning(
      "MISSING_DATE",
      "critical",
      "Missing receipt date",
      "Transaction date is required for historical exchange-rate lookup and reporting.",
      "receipt_date"
    );
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(receipt.receipt_date)) {
    pushWarning(
      "INVALID_DATE",
      "critical",
      "Invalid receipt date format",
      `Date "${receipt.receipt_date}" is not a valid YYYY-MM-DD date.`,
      "receipt_date"
    );
  } else if (receipt.receipt_date > today) {
    pushWarning(
      "FUTURE_DATE",
      "needs_review",
      "Receipt date is in the future",
      `Date ${receipt.receipt_date} is after today (${today}). Verify receipt year/day-month ordering.`,
      "receipt_date"
    );
  } else if (receipt.receipt_date < "2005-01-01") {
    pushWarning(
      "STALE_DATE",
      "possible",
      "Unusually old receipt date",
      `Date ${receipt.receipt_date} is unusually old. Confirm OCR did not misread the year.`,
      "receipt_date"
    );
  }

  // 5. Missing or non-positive amount
  if (receipt.original_amount === null || receipt.original_amount === undefined) {
    pushWarning(
      "MISSING_AMOUNT",
      "critical",
      "Missing total amount",
      "Grand total amount could not be reliably extracted. Never guessed by AI — please enter manually.",
      "original_amount"
    );
  } else if (receipt.original_amount <= 0) {
    pushWarning(
      "INVALID_AMOUNT",
      "needs_review",
      "Zero or negative amount",
      `Extracted total is ${receipt.original_amount}. Confirm if this is a refund or misread total.`,
      "original_amount"
    );
  }

  // 6. Missing / unrecognized currency
  if (!receipt.original_currency) {
    pushWarning(
      "MISSING_CURRENCY",
      "needs_review",
      "Unrecognized or missing currency",
      "Currency symbol or ISO code could not be confidently determined.",
      "original_currency"
    );
  } else if (!/^[A-Z]{3}$/.test(receipt.original_currency)) {
    pushWarning(
      "INVALID_CURRENCY",
      "needs_review",
      "Invalid currency code",
      `"${receipt.original_currency}" is not a valid 3-letter ISO-4217 currency code.`,
      "original_currency"
    );
  } else if (receipt.conversion_status === "unsupported") {
    pushWarning(
      "UNSUPPORTED_FX_CURRENCY",
      "needs_review",
      `Historical FX unsupported for ${receipt.original_currency}`,
      `Frankfurter API could not convert ${receipt.original_currency} to ${receipt.reporting_currency}.`,
      "original_currency"
    );
  } else if (receipt.conversion_status === "pending" && receipt.original_currency !== receipt.reporting_currency) {
    pushWarning(
      "FX_PENDING",
      "possible",
      "Historical exchange rate pending",
      receipt.exchange_rate_source || "Historical rate could not be fetched yet; retry FX sync.",
      "exchange_rate"
    );
  }

  // 7. Subtotal + tax vs Total reconciliation
  if (
    receipt.subtotal !== null &&
    receipt.tax_amount !== null &&
    receipt.original_amount !== null
  ) {
    const expected = new Decimal(receipt.subtotal).plus(receipt.tax_amount).toNumber();
    const diff = Math.abs(expected - receipt.original_amount);
    const tol = Math.max(0.05, receipt.original_amount * 0.015);
    if (diff > tol) {
      pushWarning(
        "TOTAL_MISMATCH",
        "needs_review",
        "Subtotal + Tax does not match Total",
        `Subtotal (${receipt.subtotal}) + Tax (${receipt.tax_amount}) = ${expected.toFixed(
          2
        )}, but total is ${receipt.original_amount}. Check for tips, discounts, or OCR misreads.`,
        "original_amount"
      );
    }
  }

  // 8. Missing tax when subtotal < total or tax > total
  if (
    receipt.tax_amount !== null &&
    receipt.original_amount !== null &&
    receipt.tax_amount > receipt.original_amount
  ) {
    pushWarning(
      "TAX_EXCEEDS_TOTAL",
      "critical",
      "Tax exceeds total amount",
      `Tax (${receipt.tax_amount}) is greater than grand total (${receipt.original_amount}).`,
      "tax_amount"
    );
  } else if (receipt.tax_amount === null && receipt.original_amount !== null) {
    pushWarning(
      "MISSING_TAX",
      "possible",
      "Tax amount not printed or missing",
      "No explicit tax breakdown was detected on this receipt.",
      "tax_amount"
    );
  }

  // 9. Line item sum verification
  const pricedItems = receipt.line_items.filter((li) => li.total_price !== null);
  if (pricedItems.length > 0) {
    const itemsSum = pricedItems
      .reduce((acc, li) => acc.plus(li.total_price ?? 0), new Decimal(0))
      .toNumber();
    const compareTarget = receipt.subtotal ?? receipt.original_amount;
    if (compareTarget !== null) {
      const diff = Math.abs(itemsSum - compareTarget);
      const tol = Math.max(0.1, compareTarget * 0.025);
      if (diff > tol) {
        pushWarning(
          "LINE_ITEM_MISMATCH",
          "possible",
          "Line items sum differs from receipt subtotal/total",
          `Line items sum to ${itemsSum.toFixed(2)}, while ${
            receipt.subtotal !== null ? "subtotal" : "total"
          } is ${compareTarget.toFixed(2)}.`,
          "line_items"
        );
      }
    }

    for (const item of receipt.line_items) {
      if (
        item.quantity !== null &&
        item.unit_price !== null &&
        item.total_price !== null
      ) {
        const expected = new Decimal(item.quantity).times(item.unit_price).toNumber();
        if (Math.abs(expected - item.total_price) > 0.1) {
          pushWarning(
            "LINE_ITEM_QTY_PRICE_MISMATCH",
            "possible",
            `Suspicious line item total: ${item.description}`,
            `${item.quantity} × ${item.unit_price} = ${expected.toFixed(
              2
            )}, recorded as ${item.total_price}.`,
            "line_items"
          );
          break;
        }
      }
    }
  }

  // 10. Surface AI extraction warnings (deduplicated)
  aiWarnings.forEach((msg, idx) => {
    const trimmed = msg.trim();
    if (!trimmed) return;
    pushWarning(
      `AI_NOTE_${idx + 1}`,
      "possible",
      "AI extraction note",
      trimmed
    );
  });

  // Determine resulting verification & processing status
  const unresolvedCritical = warnings.some(
    (w) => !w.resolved && w.severity === "critical"
  );
  const unresolvedReview = warnings.some(
    (w) => !w.resolved && w.severity === "needs_review"
  );

  let verification_status: VerificationStatus = receipt.verification_status;
  if (receipt.verification_status === "verified") {
    // Only keep verified if there are no unresolved critical blockers
    if (unresolvedCritical) {
      verification_status = "flagged";
    }
  } else if (unresolvedCritical) {
    verification_status = "flagged";
  } else if (unresolvedReview) {
    verification_status = "needs_review";
  } else {
    verification_status = "unverified";
  }

  let processing_status = receipt.processing_status;
  if (processing_status !== "failed") {
    if (verification_status === "verified") {
      processing_status = "verified";
    } else if (unresolvedCritical || unresolvedReview) {
      processing_status = "needs_review";
    } else {
      processing_status = "extracted";
    }
  }

  return {
    warnings,
    duplicate,
    verification_status,
    processing_status,
  };
}
