import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import {
  applyManualReceiptUpdate,
  bulkManageReceipts,
  changeReportingCurrency,
  createManualReceipt,
  ingestAndProcessReceipt,
} from "@/lib/receipts/pipeline";
import { buildEqualSplitShares } from "@/lib/splitting/engine";
import { executeCopilotTool } from "@/lib/ai/copilot-tools";
import {
  buildReportSummary,
  generateExpenseCsv,
  generateExpensePdfBuffer,
} from "@/lib/reports/generator";
import * as extractor from "@/lib/ai/groq-extractor";

let tempDataDir = "";

const mockFrankfurterFetch = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input);
  // Historical rates fixture for deterministic E2E testing
  if (url.includes("base=USD") && url.includes("symbols=INR")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ base: "USD", date: "2026-11-20", rates: { INR: 84.5 } }),
    } as Response;
  }
  if (url.includes("base=EUR") && url.includes("symbols=INR")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ base: "EUR", date: "2026-11-12", rates: { INR: 90.2 } }),
    } as Response;
  }
  if (url.includes("base=INR") && url.includes("symbols=USD")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ base: "INR", date: "2026-11-18", rates: { USD: 0.0118 } }),
    } as Response;
  }
  if (url.includes("base=EUR") && url.includes("symbols=USD")) {
    return {
      ok: true,
      status: 200,
      json: async () => ({ base: "EUR", date: "2026-11-12", rates: { USD: 1.07 } }),
    } as Response;
  }
  return {
    ok: false,
    status: 404,
    json: async () => ({}),
  } as Response;
}) as unknown as typeof fetch;

beforeAll(async () => {
  tempDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "receiptiq-e2e-"));
  process.env.RECEIPTIQ_DATA_DIR = tempDataDir;
});

afterAll(async () => {
  delete process.env.RECEIPTIQ_DATA_DIR;
  if (tempDataDir) {
    await fs.rm(tempDataDir, { recursive: true, force: true });
  }
});

describe("Hackathon 6 Mandatory End-to-End Scenarios", () => {
  it("runs Scenarios 1 through 6 seamlessly in an isolated store", async () => {
    const demoDir = path.join(process.cwd(), "public", "demo-receipts");
    const bufInr = await fs.readFile(path.join(demoDir, "01-bengaluru-third-wave-coffee-inr.png"));
    const bufUsd = await fs.readFile(path.join(demoDir, "02-san-francisco-blue-bottle-usd.pdf"));
    const bufEur = await fs.readFile(path.join(demoDir, "03-berlin-hotel-eur.png"));
    const bufBlur = await fs.readFile(path.join(demoDir, "05-blurry-cropped-taxi-receipt.png"));
    const bufDup = await fs.readFile(path.join(demoDir, "06-duplicate-third-wave-coffee-inr.png"));

    const spy = vi.spyOn(extractor, "extractReceiptWithGroq");

    // TEST 1: Upload multiple receipts across languages and currencies
    spy.mockResolvedValueOnce({
      merchant_name: "Third Wave Coffee Roasters",
      receipt_date: "2026-11-18",
      receipt_time: "13:42",
      total_amount: 1843.04,
      currency: "INR",
      tax_amount: 281.14,
      subtotal: 1561.9,
      category: "Meals & Dining",
      payment_method: "Visa",
      invoice_number: "TWC-8841",
      merchant_address: "Bengaluru",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Clear",
      line_items: [],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "clear",
        category: "clear",
      },
    });
    const rInr = await ingestAndProcessReceipt({
      fileName: "01-twc.png",
      mimeType: "image/png",
      size: bufInr.length,
      buffer: bufInr,
      fetchImpl: mockFrankfurterFetch,
    });
    expect(rInr.converted_amount).toBe(1843.04);

    spy.mockResolvedValueOnce({
      merchant_name: "Blue Bottle Coffee",
      receipt_date: "2026-11-20",
      receipt_time: "09:15",
      total_amount: 100,
      currency: "USD",
      tax_amount: 10,
      subtotal: 90,
      category: "Meals & Dining",
      payment_method: "Amex",
      invoice_number: "BBC-1",
      merchant_address: "San Francisco",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Clear PDF",
      line_items: [],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "clear",
        category: "clear",
      },
    });
    const rUsd = await ingestAndProcessReceipt({
      fileName: "02-bbc.pdf",
      mimeType: "application/pdf",
      size: bufUsd.length,
      buffer: bufUsd,
      fetchImpl: mockFrankfurterFetch,
    });
    expect(rUsd.converted_amount).toBe(8450);

    spy.mockResolvedValueOnce({
      merchant_name: "Hotel Mitte Berlin",
      receipt_date: "2026-11-12",
      receipt_time: "08:20",
      total_amount: 148,
      currency: "EUR",
      tax_amount: 9.68,
      subtotal: 138.32,
      category: "Accommodation",
      payment_method: "Mastercard",
      invoice_number: "HMB-1",
      merchant_address: "Berlin",
      detected_language: "German",
      image_quality: "clear",
      legibility_notes: "Clear German receipt",
      line_items: [],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "clear",
        category: "clear",
      },
    });
    const rEur = await ingestAndProcessReceipt({
      fileName: "03-berlin.png",
      mimeType: "image/png",
      size: bufEur.length,
      buffer: bufEur,
      fetchImpl: mockFrankfurterFetch,
    });
    expect(rEur.detected_language).toBe("German");
    expect(rEur.converted_amount).toBe(13349.6);

    // TEST 2: Blurry receipt flagged, NOT guessed
    spy.mockResolvedValueOnce({
      merchant_name: "Metro Express Cab",
      receipt_date: "2026-12-01",
      receipt_time: null,
      total_amount: null,
      currency: null,
      tax_amount: null,
      subtotal: null,
      category: "Travel & Transport",
      payment_method: null,
      invoice_number: null,
      merchant_address: null,
      detected_language: "English",
      image_quality: "blurry",
      legibility_notes: "Smudged total",
      line_items: [],
      warnings: ["Blurry receipt; total unreadable"],
      field_readability: {
        merchant_name: "partial",
        receipt_date: "partial",
        total_amount: "unreadable",
        currency: "missing",
        tax_amount: "missing",
        category: "partial",
      },
    });
    const rBlur = await ingestAndProcessReceipt({
      fileName: "05-blur.png",
      mimeType: "image/png",
      size: bufBlur.length,
      buffer: bufBlur,
      fetchImpl: mockFrankfurterFetch,
    });
    expect(rBlur.original_amount).toBeNull();
    expect(rBlur.verification_status).toBe("flagged");
    expect(rBlur.warnings.some((w) => w.code === "MISSING_AMOUNT")).toBe(true);

    // TEST 3: Upload duplicate receipt -> Duplicate warning must appear
    spy.mockResolvedValueOnce({
      merchant_name: "Third Wave Coffee Roasters",
      receipt_date: "2026-11-18",
      receipt_time: "13:42",
      total_amount: 1843.04,
      currency: "INR",
      tax_amount: 281.14,
      subtotal: 1561.9,
      category: "Meals & Dining",
      payment_method: "Visa",
      invoice_number: "TWC-8841",
      merchant_address: "Bengaluru",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Clear",
      line_items: [],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "clear",
        category: "clear",
      },
    });
    const rDup = await ingestAndProcessReceipt({
      fileName: "06-dup.png",
      mimeType: "image/png",
      size: bufDup.length,
      buffer: bufDup,
      fetchImpl: mockFrankfurterFetch,
    });
    expect(rDup.duplicate_status).toBe("exact_duplicate");
    expect(rDup.duplicate_of_receipt_id).toBe(rInr.id);

    // TEST 4: Manual edit amount -> totals & FX update & audit log created
    const edited = await applyManualReceiptUpdate(
      rUsd.id,
      {
        original_amount: 200,
        verification_status: "verified",
        resolution_note: "Corrected total per card statement",
      },
      mockFrankfurterFetch
    );
    expect(edited.converted_amount).toBe(16900); // 200 * 84.5
    expect(edited.verification_status).toBe("verified");

    const stateAfterEdit = await db.readState();
    expect(
      stateAfterEdit.audit_logs.some(
        (l) => l.receipt_id === rUsd.id && l.field_name === "original_amount"
      )
    ).toBe(true);

    // TEST 5: Query spending via Copilot backend tool -> references actual receipts
    const copilotTot = executeCopilotTool("get_total_expenses", {}, stateAfterEdit);
    expect((copilotTot.data as { receipt_count: number }).receipt_count).toBe(5);
    expect(copilotTot.references.map((r) => r.id)).toContain(rUsd.id);

    // TEST 6: Download CSV and PDF -> math adds up cleanly
    const report = buildReportSummary(stateAfterEdit);
    const expectedSum = 1843.04 + 16900 + 13349.6 + 1843.04;
    expect(report.totalConverted).toBeCloseTo(expectedSum, 2);

    const csv = generateExpenseCsv(report);
    expect(csv).toContain(expectedSum.toFixed(2));
    expect(csv).toContain("exact_duplicate");

    const pdf = generateExpensePdfBuffer(report);
    expect(pdf.slice(0, 5).toString("utf8")).toBe("%PDF-");

    // Global reporting currency switch test + split synchronization
    await db.mutateState((s) => {
      const members = s.team_members.slice(0, 2);
      const eurAmount = 13349.6;
      s.expense_splits.push({
        id: "split-eur-1",
        receipt_id: rEur.id,
        paid_by_member_id: members[0].id,
        split_mode: "equal",
        total_amount: eurAmount,
        currency: "INR",
        shares: buildEqualSplitShares(
          eurAmount,
          "INR",
          members.map((m) => ({ member_id: m.id, member_name: m.name })),
          members[0].id
        ),
        updated_at: new Date().toISOString(),
      });
    });

    const switched = await changeReportingCurrency("USD", mockFrankfurterFetch);
    expect(switched.settings.reporting_currency).toBe("USD");
    const eurNowUsd = switched.receipts.find((r) => r.id === rEur.id);
    expect(eurNowUsd?.converted_amount).toBe(158.36); // 148 * 1.07
    const syncedSplit = switched.expense_splits.find((s) => s.receipt_id === rEur.id);
    expect(syncedSplit?.currency).toBe("USD");
    expect(syncedSplit?.total_amount).toBe(158.36);
    expect(syncedSplit?.shares.reduce((acc, sh) => acc + sh.amount, 0)).toBe(158.36);

    // Manual expense creation + bulk verify/delete
    const manual = await createManualReceipt(
      {
        merchant_name: "Airport Metro Ticket",
        receipt_date: "2026-11-18",
        original_amount: 1000,
        original_currency: "INR",
        category: "Travel & Transport",
        verify_immediately: false,
      },
      mockFrankfurterFetch
    );
    expect(manual.file_path).toBe("manual:none");
    expect(manual.converted_amount).toBe(11.8); // 1000 * 0.0118 USD

    const bulkVerifyRes = await bulkManageReceipts("verify", [manual.id, rBlur.id]);
    expect(bulkVerifyRes.affected).toBe(1);
    expect(bulkVerifyRes.skipped).toBe(1); // rBlur skipped due to missing amount

    const bulkDeleteRes = await bulkManageReceipts("delete", [manual.id]);
    expect(bulkDeleteRes.affected).toBe(1);

    spy.mockRestore();
  });
});
