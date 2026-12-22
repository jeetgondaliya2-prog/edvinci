import Decimal from "decimal.js";
import crypto from "node:crypto";
import { db } from "@/lib/db";
import {
  extractReceiptWithGroq,
  GroqNotConfiguredError,
} from "@/lib/ai/groq-extractor";
import {
  convertReceiptAmount,
  type FetchLike,
} from "@/lib/fx/frankfurter";
import {
  computeTransparentConfidence,
  validateReceiptRecord,
} from "@/lib/validation/engine";
import { evaluatePolicies } from "@/lib/policies/engine";
import {
  buildEqualSplitShares,
  validateCustomSplitShares,
} from "@/lib/splitting/engine";
import type {
  AiExtractionOutput,
  AppDatabaseState,
  AuditLog,
  Receipt,
  ReceiptLineItem,
} from "@/lib/types";
import {
  ManualReceiptInputSchema,
  ReceiptUpdateInputSchema,
} from "@/lib/types";
import { roundMoney } from "@/lib/utils";

export const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf",
]);

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export function validateUploadFile(
  fileName: string,
  mimeType: string,
  size: number,
  buffer: Buffer
): { valid: true; normalizedMime: string } | { valid: false; error: string } {
  const ext = fileName.toLowerCase().split(".").pop() || "";
  let normalizedMime = mimeType.toLowerCase();
  if (!normalizedMime || normalizedMime === "application/octet-stream") {
    if (ext === "jpg" || ext === "jpeg") normalizedMime = "image/jpeg";
    else if (ext === "png") normalizedMime = "image/png";
    else if (ext === "pdf") normalizedMime = "application/pdf";
  }

  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported file format "${mimeType || ext}". Allowed: JPG, JPEG, PNG, PDF.`,
    };
  }
  if (size <= 0 || buffer.length === 0) {
    return {
      valid: false,
      error: `File "${fileName}" is empty (0 bytes).`,
    };
  }
  if (size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: `File "${fileName}" exceeds the 15 MB maximum upload limit.`,
    };
  }
  return { valid: true, normalizedMime };
}

function buildLineItems(
  receiptId: string,
  items: AiExtractionOutput["line_items"]
): ReceiptLineItem[] {
  return items.map((li, idx) => ({
    id: crypto.randomUUID(),
    receipt_id: receiptId,
    description: li.description,
    quantity: li.quantity ?? null,
    unit_price: li.unit_price ?? null,
    total_price: li.total_price ?? null,
    sort_order: idx,
  }));
}

export async function ingestAndProcessReceipt(params: {
  fileName: string;
  mimeType: string;
  size: number;
  buffer: Buffer;
  fetchImpl?: FetchLike;
}): Promise<Receipt> {
  const check = validateUploadFile(
    params.fileName,
    params.mimeType,
    params.size,
    params.buffer
  );
  if (!check.valid) {
    throw new Error(check.error);
  }

  const receiptId = crypto.randomUUID();
  const fileHash = crypto.createHash("sha256").update(params.buffer).digest("hex");
  const filePath = await db.saveUploadedFile(
    receiptId,
    params.fileName,
    params.buffer,
    check.normalizedMime
  );

  const initialState = await db.readState();
  const reportingCurrency = initialState.settings.reporting_currency;
  const now = new Date().toISOString();

  // Base receipt before AI extraction
  const receipt: Receipt = {
    id: receiptId,
    user_id: null,
    file_name: params.fileName,
    file_mime_type: check.normalizedMime,
    file_size: params.size,
    file_hash: fileHash,
    file_path: filePath,
    merchant_name: null,
    merchant_address: null,
    receipt_date: null,
    receipt_time: null,
    invoice_number: null,
    payment_method: null,
    original_amount: null,
    original_currency: null,
    subtotal: null,
    tax_amount: null,
    converted_amount: null,
    reporting_currency: reportingCurrency,
    exchange_rate: null,
    applied_rate_date: null,
    exchange_rate_source: null,
    conversion_status: "missing_inputs",
    category: null,
    detected_language: null,
    image_quality: "unknown",
    processing_status: "processing",
    verification_status: "unverified",
    is_demo: false,
    demo_label: null,
    duplicate_status: "none",
    duplicate_of_receipt_id: null,
    duplicate_confidence: null,
    extraction_confidence: computeTransparentConfidence({
      merchant_name: null,
      receipt_date: null,
      original_amount: null,
      original_currency: null,
      subtotal: null,
      tax_amount: null,
      category: null,
      image_quality: "unknown",
      line_items: [],
    }),
    warnings: [],
    notes: null,
    error_message: null,
    line_items: [],
    created_at: now,
    updated_at: now,
  };

  let extracted: AiExtractionOutput | null = null;
  try {
    extracted = await extractReceiptWithGroq(params.buffer, check.normalizedMime);
  } catch (err) {
    receipt.processing_status = "failed";
    receipt.verification_status = "flagged";
    receipt.error_message =
      err instanceof Error ? err.message : "Receipt extraction failed.";

    // Still run duplicate hash check & record failure warning honestly
    await db.mutateState((state) => {
      const validation = validateReceiptRecord(receipt, state.receipts);
      receipt.duplicate_status = validation.duplicate.duplicate_status;
      receipt.duplicate_of_receipt_id = validation.duplicate.duplicate_of_receipt_id;
      receipt.duplicate_confidence = validation.duplicate.duplicate_confidence;
      receipt.warnings = [
        {
          id: crypto.randomUUID(),
          code:
            err instanceof GroqNotConfiguredError
              ? "GROQ_NOT_CONFIGURED"
              : "EXTRACTION_FAILED",
          severity: "critical",
          message:
            err instanceof GroqNotConfiguredError
              ? "Groq API key not configured"
              : "AI extraction failed",
          detail: receipt.error_message || "Could not extract receipt fields.",
          resolved: false,
          resolved_at: null,
          resolution_note: null,
        },
        ...validation.warnings,
      ];
      state.receipts.unshift(receipt);
      state.audit_logs.unshift({
        id: crypto.randomUUID(),
        receipt_id: receipt.id,
        actor: "System",
        action: "upload_failed_extraction",
        field_name: null,
        old_value: null,
        new_value: receipt.error_message,
        reason: "Stored uploaded file after extraction failure for manual retry or entry.",
        created_at: new Date().toISOString(),
      });
    });

    return receipt;
  }

  // Apply extracted fields
  receipt.merchant_name = extracted.merchant_name;
  receipt.merchant_address = extracted.merchant_address;
  receipt.receipt_date = extracted.receipt_date;
  receipt.receipt_time = extracted.receipt_time;
  receipt.invoice_number = extracted.invoice_number;
  receipt.payment_method = extracted.payment_method;
  receipt.original_amount = extracted.total_amount;
  receipt.original_currency = extracted.currency;
  receipt.subtotal = extracted.subtotal;
  receipt.tax_amount = extracted.tax_amount;
  receipt.category = extracted.category;
  receipt.detected_language = extracted.detected_language;
  receipt.image_quality = extracted.image_quality;
  receipt.line_items = buildLineItems(receipt.id, extracted.line_items);

  // Fetch historical FX conversion via Frankfurter
  const fx = await convertReceiptAmount(
    receipt,
    reportingCurrency,
    initialState.exchange_rates,
    params.fetchImpl
  );
  receipt.converted_amount = fx.converted_amount;
  receipt.reporting_currency = fx.reporting_currency;
  receipt.exchange_rate = fx.exchange_rate;
  receipt.applied_rate_date = fx.applied_rate_date;
  receipt.exchange_rate_source = fx.exchange_rate_source;
  receipt.conversion_status = fx.conversion_status;

  // Deterministic transparent confidence
  receipt.extraction_confidence = computeTransparentConfidence(
    receipt,
    extracted.field_readability
  );

  // Persist atomically with validation + duplicate detection + policy checks
  const saved = await db.mutateState((state) => {
    if (fx.newCacheRecord) {
      const exists = state.exchange_rates.some(
        (er) =>
          er.base_currency === fx.newCacheRecord!.base_currency &&
          er.target_currency === fx.newCacheRecord!.target_currency &&
          er.requested_date === fx.newCacheRecord!.requested_date
      );
      if (!exists) state.exchange_rates.push(fx.newCacheRecord);
    }

    const validation = validateReceiptRecord(
      receipt,
      state.receipts,
      extracted?.warnings ?? []
    );
    receipt.warnings = validation.warnings;
    receipt.duplicate_status = validation.duplicate.duplicate_status;
    receipt.duplicate_of_receipt_id = validation.duplicate.duplicate_of_receipt_id;
    receipt.duplicate_confidence = validation.duplicate.duplicate_confidence;
    receipt.verification_status = validation.verification_status;
    receipt.processing_status = validation.processing_status;
    receipt.updated_at = new Date().toISOString();

    state.receipts.unshift(receipt);
    state.policy_violations = evaluatePolicies(state);

    state.audit_logs.unshift({
      id: crypto.randomUUID(),
      receipt_id: receipt.id,
      actor: "Groq Extraction + Validation Engine",
      action: "receipt_extracted",
      field_name: null,
      old_value: null,
      new_value: `${receipt.merchant_name || "Unknown"} · ${
        receipt.original_amount ?? "?"
      } ${receipt.original_currency ?? "?"}`,
      reason: `Confidence ${receipt.extraction_confidence.overall}%, ${receipt.warnings.length} warning(s).`,
      created_at: new Date().toISOString(),
    });

    return receipt;
  });

  return saved;
}

export async function reprocessReceipt(
  receiptId: string,
  fetchImpl?: FetchLike
): Promise<Receipt> {
  const state = await db.readState();
  const existing = state.receipts.find((r) => r.id === receiptId);
  if (!existing) {
    throw new Error(`Receipt ${receiptId} not found.`);
  }
  const buffer = await db.readUploadedFile(existing.file_path);
  if (!buffer) {
    throw new Error("Original receipt file could not be loaded from storage.");
  }

  const extracted = await extractReceiptWithGroq(
    buffer,
    existing.file_mime_type
  );
  const fx = await convertReceiptAmount(
    {
      original_amount: extracted.total_amount,
      original_currency: extracted.currency,
      receipt_date: extracted.receipt_date,
    },
    state.settings.reporting_currency,
    state.exchange_rates,
    fetchImpl
  );

  return db.mutateState((mutState) => {
    const target = mutState.receipts.find((r) => r.id === receiptId);
    if (!target) throw new Error(`Receipt ${receiptId} not found.`);

    if (fx.newCacheRecord) {
      const hasRate = mutState.exchange_rates.some(
        (er) =>
          er.base_currency === fx.newCacheRecord!.base_currency &&
          er.target_currency === fx.newCacheRecord!.target_currency &&
          er.requested_date === fx.newCacheRecord!.requested_date
      );
      if (!hasRate) mutState.exchange_rates.push(fx.newCacheRecord);
    }

    target.merchant_name = extracted.merchant_name;
    target.merchant_address = extracted.merchant_address;
    target.receipt_date = extracted.receipt_date;
    target.receipt_time = extracted.receipt_time;
    target.invoice_number = extracted.invoice_number;
    target.payment_method = extracted.payment_method;
    target.original_amount = extracted.total_amount;
    target.original_currency = extracted.currency;
    target.subtotal = extracted.subtotal;
    target.tax_amount = extracted.tax_amount;
    target.category = extracted.category;
    target.detected_language = extracted.detected_language;
    target.image_quality = extracted.image_quality;
    target.line_items = buildLineItems(target.id, extracted.line_items);
    target.error_message = null;
    target.converted_amount = fx.converted_amount;
    target.reporting_currency = fx.reporting_currency;
    target.exchange_rate = fx.exchange_rate;
    target.applied_rate_date = fx.applied_rate_date;
    target.exchange_rate_source = fx.exchange_rate_source;
    target.conversion_status = fx.conversion_status;
    target.processing_status = "extracted";
    target.warnings = target.warnings.filter(
      (w) =>
        w.code !== "EXTRACTION_FAILED" &&
        w.code !== "GROQ_NOT_CONFIGURED" &&
        w.code !== "GEMINI_NOT_CONFIGURED"
    );

    target.extraction_confidence = computeTransparentConfidence(
      target,
      extracted.field_readability
    );
    const val = validateReceiptRecord(
      target,
      mutState.receipts,
      extracted.warnings
    );
    target.warnings = val.warnings;
    target.duplicate_status = val.duplicate.duplicate_status;
    target.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
    target.duplicate_confidence = val.duplicate.duplicate_confidence;
    target.verification_status = val.verification_status;
    target.processing_status = val.processing_status;
    target.updated_at = new Date().toISOString();

    mutState.policy_violations = evaluatePolicies(mutState);
    mutState.audit_logs.unshift({
      id: crypto.randomUUID(),
      receipt_id: target.id,
      actor: "User + Groq AI",
      action: "receipt_reprocessed",
      field_name: null,
      old_value: null,
      new_value: `${target.merchant_name || "Unknown"} · ${target.original_amount ?? "?"}`,
      reason: "Manual retry of AI receipt extraction.",
      created_at: new Date().toISOString(),
    });
    return target;
  });
}

export async function applyManualReceiptUpdate(
  receiptId: string,
  rawPatch: unknown,
  fetchImpl?: FetchLike
): Promise<Receipt> {
  const parsed = ReceiptUpdateInputSchema.safeParse(rawPatch);
  if (!parsed.success) {
    throw new Error(
      `Invalid receipt update payload: ${parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }
  const patch = parsed.data;

  const currentState = await db.readState();
  const current = currentState.receipts.find((r) => r.id === receiptId);
  if (!current) {
    throw new Error(`Receipt ${receiptId} not found.`);
  }

  // Determine whether FX conversion needs to be refreshed
  const nextDate =
    patch.receipt_date !== undefined
      ? patch.receipt_date || null
      : current.receipt_date;
  const nextAmount =
    patch.original_amount !== undefined
      ? patch.original_amount
      : current.original_amount;
  const nextCurrency =
    patch.original_currency !== undefined
      ? patch.original_currency || null
      : current.original_currency;

  const fxRelevantChange =
    nextDate !== current.receipt_date ||
    nextAmount !== current.original_amount ||
    nextCurrency !== current.original_currency ||
    current.conversion_status === "pending";

  const fx = fxRelevantChange
    ? await convertReceiptAmount(
        {
          original_amount: nextAmount,
          original_currency: nextCurrency,
          receipt_date: nextDate,
        },
        currentState.settings.reporting_currency,
        currentState.exchange_rates,
        fetchImpl
      )
    : null;

  return db.mutateState((state) => {
    const target = state.receipts.find((r) => r.id === receiptId);
    if (!target) throw new Error(`Receipt ${receiptId} not found.`);

    const now = new Date().toISOString();
    const auditEntries: AuditLog[] = [];

    const recordChange = (
      field: string,
      oldVal: unknown,
      newVal: unknown,
      action = "manual_edit"
    ) => {
      const o = oldVal === null || oldVal === undefined ? "" : String(oldVal);
      const n = newVal === null || newVal === undefined ? "" : String(newVal);
      if (o !== n) {
        auditEntries.push({
          id: crypto.randomUUID(),
          receipt_id: target.id,
          actor: state.settings.user_name || "User",
          action,
          field_name: field,
          old_value: o || "(empty)",
          new_value: n || "(empty)",
          reason: patch.resolution_note || null,
          created_at: now,
        });
      }
    };

    if (patch.merchant_name !== undefined) {
      const val = patch.merchant_name?.trim() || null;
      recordChange("merchant_name", target.merchant_name, val);
      target.merchant_name = val;
    }
    if (patch.merchant_address !== undefined) {
      const val = patch.merchant_address?.trim() || null;
      recordChange("merchant_address", target.merchant_address, val);
      target.merchant_address = val;
    }
    if (patch.receipt_date !== undefined) {
      const val = patch.receipt_date?.trim() || null;
      recordChange("receipt_date", target.receipt_date, val);
      target.receipt_date = val;
    }
    if (patch.receipt_time !== undefined) {
      const val = patch.receipt_time?.trim() || null;
      recordChange("receipt_time", target.receipt_time, val);
      target.receipt_time = val;
    }
    if (patch.invoice_number !== undefined) {
      const val = patch.invoice_number?.trim() || null;
      recordChange("invoice_number", target.invoice_number, val);
      target.invoice_number = val;
    }
    if (patch.payment_method !== undefined) {
      const val = patch.payment_method?.trim() || null;
      recordChange("payment_method", target.payment_method, val);
      target.payment_method = val;
    }
    if (patch.original_amount !== undefined) {
      recordChange("original_amount", target.original_amount, patch.original_amount);
      target.original_amount = patch.original_amount;
    }
    if (patch.original_currency !== undefined) {
      const val = patch.original_currency?.trim().toUpperCase() || null;
      recordChange("original_currency", target.original_currency, val);
      target.original_currency = val;
    }
    if (patch.subtotal !== undefined) {
      recordChange("subtotal", target.subtotal, patch.subtotal);
      target.subtotal = patch.subtotal;
    }
    if (patch.tax_amount !== undefined) {
      recordChange("tax_amount", target.tax_amount, patch.tax_amount);
      target.tax_amount = patch.tax_amount;
    }
    if (patch.category !== undefined) {
      const val = patch.category?.trim() || null;
      recordChange("category", target.category, val);
      target.category = val;
    }
    if (patch.notes !== undefined) {
      const val = patch.notes?.trim() || null;
      recordChange("notes", target.notes, val);
      target.notes = val;
    }
    if (patch.duplicate_status !== undefined) {
      recordChange("duplicate_status", target.duplicate_status, patch.duplicate_status);
      target.duplicate_status = patch.duplicate_status;
      if (patch.duplicate_status === "resolved_not_duplicate") {
        target.duplicate_of_receipt_id = null;
        target.duplicate_confidence = null;
      }
    }
    if (patch.line_items !== undefined) {
      recordChange(
        "line_items",
        `${target.line_items.length} item(s)`,
        `${patch.line_items.length} item(s)`
      );
      target.line_items = patch.line_items.map((li, idx) => ({
        id: li.id || crypto.randomUUID(),
        receipt_id: target.id,
        description: li.description,
        quantity: li.quantity,
        unit_price: li.unit_price,
        total_price: li.total_price,
        sort_order: idx,
      }));
    }

    // Apply FX update if recalculated
    if (fx) {
      if (fx.newCacheRecord) {
        const exists = state.exchange_rates.some(
          (er) =>
            er.base_currency === fx.newCacheRecord!.base_currency &&
            er.target_currency === fx.newCacheRecord!.target_currency &&
            er.requested_date === fx.newCacheRecord!.requested_date
        );
        if (!exists) state.exchange_rates.push(fx.newCacheRecord);
      }
      target.converted_amount = fx.converted_amount;
      target.reporting_currency = fx.reporting_currency;
      target.exchange_rate = fx.exchange_rate;
      target.applied_rate_date = fx.applied_rate_date;
      target.exchange_rate_source = fx.exchange_rate_source;
      target.conversion_status = fx.conversion_status;
    }

    // Resolve requested warnings
    if (patch.resolve_warning_ids && patch.resolve_warning_ids.length > 0) {
      const idSet = new Set(patch.resolve_warning_ids);
      for (const w of target.warnings) {
        if (idSet.has(w.id) && !w.resolved) {
          w.resolved = true;
          w.resolved_at = now;
          w.resolution_note = patch.resolution_note || "Resolved by reviewer";
          if (w.code === "EXACT_DUPLICATE" || w.code === "LIKELY_DUPLICATE") {
            target.duplicate_status = "resolved_not_duplicate";
            target.duplicate_of_receipt_id = null;
            target.duplicate_confidence = null;
          }
          auditEntries.push({
            id: crypto.randomUUID(),
            receipt_id: target.id,
            actor: state.settings.user_name || "User",
            action: "warning_resolved",
            field_name: w.code,
            old_value: "unresolved",
            new_value: "resolved",
            reason: w.resolution_note,
            created_at: now,
          });
        }
      }
    }

    // If user verified the receipt, auto-mark reviewed soft/review warnings when requested
    if (patch.verification_status !== undefined) {
      recordChange(
        "verification_status",
        target.verification_status,
        patch.verification_status,
        patch.verification_status === "verified" ? "verified" : "status_change"
      );
      target.verification_status = patch.verification_status;
      if (patch.verification_status === "verified") {
        const resolveReview = patch.resolve_review_warnings !== false;
        for (const w of target.warnings) {
          if (
            w.code === "POOR_IMAGE_QUALITY" ||
            w.code === "MISSING_TAX" ||
            w.code.startsWith("AI_NOTE_") ||
            (resolveReview &&
              (w.code === "TOTAL_MISMATCH" ||
                w.code === "LINE_ITEM_MISMATCH" ||
                w.code === "LINE_ITEM_QTY_PRICE_MISMATCH" ||
                w.code === "FUTURE_DATE" ||
                w.code === "STALE_DATE" ||
                w.code === "FX_PENDING"))
          ) {
            w.resolved = true;
            w.resolved_at = now;
            w.resolution_note = w.resolution_note || "Reviewed & verified by human";
          }
        }
      }
    }

    // Clear failed processing status once user supplies manual edits
    if (
      target.processing_status === "failed" &&
      (target.merchant_name || target.original_amount !== null)
    ) {
      target.processing_status = "extracted";
      target.error_message = null;
    }

    // Recompute confidence and re-run validation engine
    target.extraction_confidence = computeTransparentConfidence(target);
    const val = validateReceiptRecord(target, state.receipts);
    target.warnings = val.warnings;
    target.duplicate_status = val.duplicate.duplicate_status;
    target.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
    target.duplicate_confidence = val.duplicate.duplicate_confidence;
    target.verification_status = val.verification_status;
    target.processing_status = val.processing_status;
    target.updated_at = now;

    // Keep equal expense splits synchronized if converted amount changed
    const existingSplit = state.expense_splits.find((s) => s.receipt_id === target.id);
    if (existingSplit && existingSplit.split_mode === "equal") {
      const splitTotal =
        target.converted_amount ?? target.original_amount ?? existingSplit.total_amount;
      existingSplit.total_amount = splitTotal;
      existingSplit.currency = target.reporting_currency;
      existingSplit.shares = buildEqualSplitShares(
        splitTotal,
        target.reporting_currency,
        existingSplit.shares.map((sh) => ({
          member_id: sh.member_id,
          member_name: sh.member_name,
        })),
        existingSplit.paid_by_member_id
      );
      existingSplit.updated_at = now;
    }

    state.policy_violations = evaluatePolicies(state);
    if (auditEntries.length > 0) {
      state.audit_logs.unshift(...auditEntries);
    }

    return target;
  });
}

export async function changeReportingCurrency(
  newCurrency: string,
  fetchImpl?: FetchLike
): Promise<AppDatabaseState> {
  const targetCurrency = newCurrency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(targetCurrency)) {
    throw new Error(`Invalid reporting currency: ${newCurrency}`);
  }

  const snapshot = await db.readState();
  const conversions = await Promise.all(
    snapshot.receipts.map(async (r) => ({
      id: r.id,
      fx: await convertReceiptAmount(
        r,
        targetCurrency,
        snapshot.exchange_rates,
        fetchImpl
      ),
    }))
  );

  return db.mutateState((state) => {
    const prevCurrency = state.settings.reporting_currency;
    state.settings.reporting_currency = targetCurrency;

    for (const { id, fx } of conversions) {
      if (fx.newCacheRecord) {
        const exists = state.exchange_rates.some(
          (er) =>
            er.base_currency === fx.newCacheRecord!.base_currency &&
            er.target_currency === fx.newCacheRecord!.target_currency &&
            er.requested_date === fx.newCacheRecord!.requested_date
        );
        if (!exists) state.exchange_rates.push(fx.newCacheRecord);
      }

      const rec = state.receipts.find((r) => r.id === id);
      if (!rec) continue;
      rec.converted_amount = fx.converted_amount;
      rec.reporting_currency = fx.reporting_currency;
      rec.exchange_rate = fx.exchange_rate;
      rec.applied_rate_date = fx.applied_rate_date;
      rec.exchange_rate_source = fx.exchange_rate_source;
      rec.conversion_status = fx.conversion_status;

      const val = validateReceiptRecord(rec, state.receipts);
      rec.warnings = val.warnings;
      rec.verification_status = val.verification_status;
      rec.processing_status = val.processing_status;
      rec.updated_at = new Date().toISOString();

      // Synchronize any attached expense split into the new reporting currency
      const split = state.expense_splits.find((s) => s.receipt_id === rec.id);
      if (split) {
        const nextTotal = rec.converted_amount ?? rec.original_amount ?? split.total_amount;
        const nextCurrency =
          rec.converted_amount !== null
            ? rec.reporting_currency
            : rec.original_currency || targetCurrency;
        if (split.split_mode === "equal") {
          split.total_amount = nextTotal;
          split.currency = nextCurrency;
          split.shares = buildEqualSplitShares(
            nextTotal,
            nextCurrency,
            split.shares.map((sh) => ({
              member_id: sh.member_id,
              member_name: sh.member_name,
            })),
            split.paid_by_member_id
          );
          // Preserve settlement flags
          const settledSet = new Set(
            split.shares.filter((sh) => sh.is_settled).map((sh) => sh.member_id)
          );
          split.shares.forEach((sh) => {
            if (settledSet.has(sh.member_id)) sh.is_settled = true;
          });
        } else if (split.total_amount > 0 && split.shares.length > 0) {
          const oldTotal = split.total_amount;
          const scaled = split.shares.map((sh) => ({
            member_id: sh.member_id,
            member_name: sh.member_name,
            amount: roundMoney(
              new Decimal(sh.amount).div(oldTotal).times(nextTotal).toNumber(),
              nextCurrency
            ),
            is_settled: sh.is_settled,
          }));
          const sumScaled = scaled.reduce(
            (acc, s) => acc.plus(s.amount),
            new Decimal(0)
          );
          const diff = new Decimal(nextTotal).minus(sumScaled);
          scaled[0].amount = roundMoney(
            new Decimal(scaled[0].amount).plus(diff).toNumber(),
            nextCurrency
          );
          split.total_amount = nextTotal;
          split.currency = nextCurrency;
          split.shares = validateCustomSplitShares(
            nextTotal,
            nextCurrency,
            scaled,
            split.paid_by_member_id
          );
        }
        split.updated_at = new Date().toISOString();
      }
    }

    state.policy_violations = evaluatePolicies(state);

    if (prevCurrency !== targetCurrency) {
      state.audit_logs.unshift({
        id: crypto.randomUUID(),
        receipt_id: null,
        actor: state.settings.user_name || "User",
        action: "reporting_currency_changed",
        field_name: "reporting_currency",
        old_value: prevCurrency,
        new_value: targetCurrency,
        reason: `Recalculated ${state.receipts.length} receipt(s) using historical FX rates.`,
        created_at: new Date().toISOString(),
      });
    }

    return state;
  });
}

export async function createManualReceipt(
  rawInput: unknown,
  fetchImpl?: FetchLike
): Promise<Receipt> {
  const parsed = ManualReceiptInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new Error(
      `Invalid manual expense: ${parsed.error.issues
        .map((i) => i.message)
        .join("; ")}`
    );
  }
  const input = parsed.data;
  const state = await db.readState();
  const reportingCurrency = state.settings.reporting_currency;
  const now = new Date().toISOString();
  const receiptId = crypto.randomUUID();
  const syntheticHash = crypto
    .createHash("sha256")
    .update(
      `manual:${receiptId}:${input.merchant_name}:${input.receipt_date}:${input.original_amount}:${input.original_currency}`
    )
    .digest("hex");

  const fx = await convertReceiptAmount(
    {
      original_amount: input.original_amount,
      original_currency: input.original_currency,
      receipt_date: input.receipt_date,
    },
    reportingCurrency,
    state.exchange_rates,
    fetchImpl
  );

  const receipt: Receipt = {
    id: receiptId,
    user_id: null,
    file_name: `${input.merchant_name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 40)}-${input.receipt_date}.manual`,
    file_mime_type: "text/plain",
    file_size: 0,
    file_hash: syntheticHash,
    file_path: "manual:none",
    merchant_name: input.merchant_name,
    merchant_address: input.merchant_address ?? null,
    receipt_date: input.receipt_date,
    receipt_time: null,
    invoice_number: input.invoice_number ?? null,
    payment_method: input.payment_method ?? null,
    original_amount: input.original_amount,
    original_currency: input.original_currency,
    subtotal: input.subtotal ?? null,
    tax_amount: input.tax_amount ?? null,
    converted_amount: fx.converted_amount,
    reporting_currency: fx.reporting_currency,
    exchange_rate: fx.exchange_rate,
    applied_rate_date: fx.applied_rate_date,
    exchange_rate_source: fx.exchange_rate_source,
    conversion_status: fx.conversion_status,
    category: input.category,
    detected_language: "English",
    image_quality: "clear",
    processing_status: input.verify_immediately ? "verified" : "extracted",
    verification_status: input.verify_immediately ? "verified" : "unverified",
    is_demo: false,
    demo_label: null,
    duplicate_status: "none",
    duplicate_of_receipt_id: null,
    duplicate_confidence: null,
    extraction_confidence: computeTransparentConfidence({
      merchant_name: input.merchant_name,
      receipt_date: input.receipt_date,
      original_amount: input.original_amount,
      original_currency: input.original_currency,
      subtotal: input.subtotal ?? null,
      tax_amount: input.tax_amount ?? null,
      category: input.category,
      image_quality: "clear",
      line_items: [],
    }),
    warnings: [],
    notes: input.notes ?? "Entered manually via Expenses Ledger.",
    error_message: null,
    line_items: [],
    created_at: now,
    updated_at: now,
  };

  return db.mutateState((mutState) => {
    if (fx.newCacheRecord) {
      const exists = mutState.exchange_rates.some(
        (er) =>
          er.base_currency === fx.newCacheRecord!.base_currency &&
          er.target_currency === fx.newCacheRecord!.target_currency &&
          er.requested_date === fx.newCacheRecord!.requested_date
      );
      if (!exists) mutState.exchange_rates.push(fx.newCacheRecord);
    }

    const val = validateReceiptRecord(receipt, mutState.receipts);
    receipt.warnings = val.warnings;
    if (input.verify_immediately) {
      for (const w of receipt.warnings) {
        if (w.code === "MISSING_TAX") {
          w.resolved = true;
          w.resolved_at = now;
          w.resolution_note = "Confirmed no tax on manual entry";
        }
      }
    }
    receipt.duplicate_status = val.duplicate.duplicate_status;
    receipt.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
    receipt.duplicate_confidence = val.duplicate.duplicate_confidence;
    receipt.verification_status = val.verification_status;
    receipt.processing_status = val.processing_status;

    mutState.receipts.unshift(receipt);
    mutState.policy_violations = evaluatePolicies(mutState);
    mutState.audit_logs.unshift({
      id: crypto.randomUUID(),
      receipt_id: receipt.id,
      actor: mutState.settings.user_name || "User",
      action: "manual_receipt_created",
      field_name: null,
      old_value: null,
      new_value: `${receipt.merchant_name} · ${receipt.original_amount} ${receipt.original_currency}`,
      reason: "Manual expense entry",
      created_at: now,
    });

    return receipt;
  });
}

export async function bulkManageReceipts(
  action: "verify" | "delete",
  receiptIds: string[]
): Promise<{ affected: number; skipped: number }> {
  const idSet = new Set(receiptIds);
  if (idSet.size === 0) return { affected: 0, skipped: 0 };

  if (action === "delete") {
    const snap = await db.readState();
    const toDelete = snap.receipts.filter((r) => idSet.has(r.id));
    for (const r of toDelete) {
      await db.deleteUploadedFile(r.file_path);
    }

    return db.mutateState((state) => {
      const before = state.receipts.length;
      state.receipts = state.receipts.filter((r) => !idSet.has(r.id));
      state.expense_splits = state.expense_splits.filter(
        (s) => !idSet.has(s.receipt_id)
      );
      for (const rec of state.receipts) {
        if (rec.duplicate_of_receipt_id && idSet.has(rec.duplicate_of_receipt_id)) {
          rec.duplicate_of_receipt_id = null;
          rec.duplicate_status = "none";
          rec.duplicate_confidence = null;
          const val = validateReceiptRecord(rec, state.receipts);
          rec.warnings = val.warnings;
          rec.duplicate_status = val.duplicate.duplicate_status;
          rec.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
          rec.duplicate_confidence = val.duplicate.duplicate_confidence;
          rec.verification_status = val.verification_status;
          rec.processing_status = val.processing_status;
        }
      }
      state.policy_violations = evaluatePolicies(state);
      const removed = before - state.receipts.length;
      if (removed > 0) {
        state.audit_logs.unshift({
          id: crypto.randomUUID(),
          receipt_id: null,
          actor: state.settings.user_name || "User",
          action: "bulk_delete",
          field_name: null,
          old_value: `${removed} receipt(s)`,
          new_value: "deleted",
          reason: "Bulk deleted from Receipt Inbox",
          created_at: new Date().toISOString(),
        });
      }
      return { affected: removed, skipped: idSet.size - removed };
    });
  }

  // Bulk verify
  return db.mutateState((state) => {
    let affected = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    for (const rec of state.receipts) {
      if (!idSet.has(rec.id)) continue;
      const hasCriticalBlocker =
        !rec.merchant_name ||
        !rec.receipt_date ||
        rec.original_amount === null ||
        rec.duplicate_status === "exact_duplicate";

      if (hasCriticalBlocker) {
        skipped++;
        continue;
      }

      for (const w of rec.warnings) {
        if (w.severity !== "critical") {
          w.resolved = true;
          w.resolved_at = now;
          w.resolution_note = w.resolution_note || "Bulk verified by reviewer";
        }
      }
      rec.verification_status = "verified";
      const val = validateReceiptRecord(rec, state.receipts);
      rec.warnings = val.warnings;
      rec.verification_status = val.verification_status;
      rec.processing_status = val.processing_status;
      rec.updated_at = now;
      if (rec.verification_status === "verified") {
        affected++;
      } else {
        skipped++;
      }
    }

    if (affected > 0) {
      state.audit_logs.unshift({
        id: crypto.randomUUID(),
        receipt_id: null,
        actor: state.settings.user_name || "User",
        action: "bulk_verify",
        field_name: null,
        old_value: "pending",
        new_value: `${affected} verified`,
        reason: "Bulk approved from Receipt Inbox",
        created_at: now,
      });
    }

    return { affected, skipped };
  });
}
