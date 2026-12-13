import { describe, expect, it } from "vitest";
import {
  computeTransparentConfidence,
  detectDuplicates,
  validateReceiptRecord,
} from "@/lib/validation/engine";
import type { Receipt } from "@/lib/types";

function makeReceipt(overrides: Partial<Receipt> = {}): Receipt {
  const base: Receipt = {
    id: "rec-1",
    user_id: null,
    file_name: "receipt.png",
    file_mime_type: "image/png",
    file_size: 1024,
    file_hash: "hash-a",
    file_path: "local:receipt.png",
    merchant_name: "Third Wave Coffee",
    merchant_address: "Bengaluru",
    receipt_date: "2026-11-18",
    receipt_time: "13:00",
    invoice_number: "INV-1",
    payment_method: "Card",
    original_amount: 1000,
    original_currency: "INR",
    subtotal: 900,
    tax_amount: 100,
    converted_amount: 1000,
    reporting_currency: "INR",
    exchange_rate: 1,
    applied_rate_date: "2026-11-18",
    exchange_rate_source: "Identity (1:1)",
    conversion_status: "same_currency",
    category: "Meals & Dining",
    detected_language: "English",
    image_quality: "clear",
    processing_status: "extracted",
    verification_status: "unverified",
    is_demo: false,
    demo_label: null,
    duplicate_status: "none",
    duplicate_of_receipt_id: null,
    duplicate_confidence: null,
    extraction_confidence: {
      overall: 95,
      merchant_name: 95,
      receipt_date: 95,
      total_amount: 95,
      currency: 95,
      tax_amount: 95,
      category: 95,
      methodology: "test",
      field_details: {},
    },
    warnings: [],
    notes: null,
    error_message: null,
    line_items: [],
    created_at: "2026-11-18T10:00:00Z",
    updated_at: "2026-11-18T10:00:00Z",
  };
  const merged = { ...base, ...overrides };
  merged.extraction_confidence = computeTransparentConfidence(merged);
  return merged;
}

describe("Duplicate & Receipt Validation Engine", () => {
  it("flags exact binary SHA-256 duplicate with 100% confidence", () => {
    const r1 = makeReceipt({ id: "r1", file_hash: "abc123" });
    const r2 = makeReceipt({ id: "r2", file_hash: "abc123" });
    const dup = detectDuplicates(r2, [r1, r2]);
    expect(dup.duplicate_status).toBe("exact_duplicate");
    expect(dup.duplicate_of_receipt_id).toBe("r1");
    expect(dup.duplicate_confidence).toBe(100);
  });

  it("flags fuzzy duplicate when different image has same merchant, date, amount, and currency", () => {
    const r1 = makeReceipt({
      id: "r1",
      file_hash: "hash-photo-1",
      merchant_name: "Blue Bottle Coffee Inc",
      receipt_date: "2026-11-20",
      original_amount: 124.5,
      original_currency: "USD",
    });
    const r2 = makeReceipt({
      id: "r2",
      file_hash: "hash-photo-2",
      merchant_name: "Blue Bottle Coffee",
      receipt_date: "2026-11-20",
      original_amount: 124.5,
      original_currency: "USD",
      invoice_number: null,
    });
    const dup = detectDuplicates(r2, [r1, r2]);
    expect(dup.duplicate_status).toBe("likely_duplicate");
    expect(dup.duplicate_of_receipt_id).toBe("r1");
    expect(dup.duplicate_confidence).toBeGreaterThanOrEqual(70);
  });

  it("detects subtotal + tax mismatch and line-item sum mismatch", () => {
    const rec = makeReceipt({
      subtotal: 800,
      tax_amount: 100,
      original_amount: 1200, // 800 + 100 != 1200
      line_items: [
        {
          id: "li-1",
          receipt_id: "rec-1",
          description: "Coffee",
          quantity: 2,
          unit_price: 250,
          total_price: 600, // 2*250 != 600
          sort_order: 0,
        },
      ],
    });
    const res = validateReceiptRecord(rec, [rec]);
    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain("TOTAL_MISMATCH");
    expect(codes).toContain("LINE_ITEM_MISMATCH");
    expect(codes).toContain("LINE_ITEM_QTY_PRICE_MISMATCH");
    expect(res.verification_status).toBe("needs_review");
  });

  it("flags missing merchant, date, amount, currency, and blurry image as critical/review", () => {
    const rec = makeReceipt({
      merchant_name: null,
      receipt_date: null,
      original_amount: null,
      original_currency: null,
      image_quality: "unreadable",
    });
    const res = validateReceiptRecord(rec, [rec]);
    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain("MISSING_MERCHANT");
    expect(codes).toContain("MISSING_DATE");
    expect(codes).toContain("MISSING_AMOUNT");
    expect(codes).toContain("MISSING_CURRENCY");
    expect(codes).toContain("UNREADABLE_DOCUMENT");
    expect(res.verification_status).toBe("flagged");
  });
});
