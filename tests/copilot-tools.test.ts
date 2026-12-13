import { describe, expect, it } from "vitest";
import { executeCopilotTool } from "@/lib/ai/copilot-tools";
import type { AppDatabaseState, Receipt } from "@/lib/types";

function makeState(): AppDatabaseState {
  const r1: Receipt = {
    id: "rec-1",
    user_id: null,
    file_name: "twc.png",
    file_mime_type: "image/png",
    file_size: 1000,
    file_hash: "h1",
    file_path: "local:twc.png",
    merchant_name: "Third Wave Coffee",
    merchant_address: null,
    receipt_date: "2026-03-10",
    receipt_time: null,
    invoice_number: null,
    payment_method: null,
    original_amount: 1800,
    original_currency: "INR",
    subtotal: 1500,
    tax_amount: 300,
    converted_amount: 1800,
    reporting_currency: "INR",
    exchange_rate: 1,
    applied_rate_date: "2026-03-10",
    exchange_rate_source: "Identity",
    conversion_status: "same_currency",
    category: "Meals & Dining",
    detected_language: "English",
    image_quality: "clear",
    processing_status: "verified",
    verification_status: "verified",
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
    created_at: "2026-03-10T00:00:00Z",
    updated_at: "2026-03-10T00:00:00Z",
  };

  const r2: Receipt = {
    ...r1,
    id: "rec-2",
    file_name: "flight.pdf",
    file_hash: "h2",
    merchant_name: "IndiGo Airlines",
    receipt_date: "2026-03-15",
    original_amount: 100,
    original_currency: "USD",
    tax_amount: 10,
    converted_amount: 8400,
    exchange_rate: 84,
    category: "Travel & Transport",
    verification_status: "needs_review",
    processing_status: "needs_review",
    duplicate_status: "likely_duplicate",
    duplicate_of_receipt_id: "rec-1",
    duplicate_confidence: 82,
  };

  return {
    settings: {
      company_name: "Test Co",
      report_title_prefix: "Report",
      reporting_currency: "INR",
      user_name: "User",
      user_email: "u@test.dev",
    },
    receipts: [r1, r2],
    exchange_rates: [],
    policies: [],
    policy_violations: [
      {
        id: "v1",
        receipt_id: "rec-1",
        policy_id: "p1",
        policy_name: "Meal Cap",
        receipt_merchant: "Third Wave Coffee",
        receipt_amount: 1800,
        allowed_amount: 1500,
        excess_amount: 300,
        currency: "INR",
        reason: "Exceeded meal cap",
        status: "open",
        created_at: "2026-03-10T00:00:00Z",
      },
    ],
    team_members: [],
    expense_splits: [],
    audit_logs: [],
  };
}

describe("ReceiptIQ Copilot Deterministic Backend Tools", () => {
  it("executes all 10 copilot tools accurately with grounded receipt references", () => {
    const state = makeState();

    const tot = executeCopilotTool("get_total_expenses", {}, state);
    expect((tot.data as { total_amount: number }).total_amount).toBe(10200);
    expect(tot.references).toHaveLength(2);

    const cat = executeCopilotTool("get_expenses_by_category", {}, state);
    expect(
      (cat.data as { categories: Array<{ category: string }> }).categories[0].category
    ).toBe("Travel & Transport");

    const range = executeCopilotTool(
      "get_expenses_by_date_range",
      { start_date: "2026-03-01", end_date: "2026-03-31", min_amount: 5000 },
      state
    );
    expect((range.data as { receipt_count: number }).receipt_count).toBe(1);
    expect(range.references[0].id).toBe("rec-2");

    const top = executeCopilotTool("get_top_merchants", { limit: 5 }, state);
    expect(
      (top.data as { top_merchants: Array<{ merchant: string }> }).top_merchants[0].merchant
    ).toBe("IndiGo Airlines");

    const dups = executeCopilotTool("get_duplicate_receipts", {}, state);
    expect((dups.data as { duplicate_count: number }).duplicate_count).toBe(1);

    const pending = executeCopilotTool("get_pending_receipts", {}, state);
    expect((pending.data as { pending_count: number }).pending_count).toBe(1);

    const tax = executeCopilotTool("get_tax_summary", {}, state);
    expect((tax.data as { total_tax_converted: number }).total_tax_converted).toBe(1140);

    const byCur = executeCopilotTool("get_expenses_by_currency", { currency: "USD" }, state);
    expect((byCur.data as { currencies: Array<{ original_total: number }> }).currencies[0].original_total).toBe(100);

    const pol = executeCopilotTool("get_policy_violations", {}, state);
    expect((pol.data as { violation_count: number }).violation_count).toBe(1);

    const det = executeCopilotTool("get_receipt_details", { merchant_query: "Third Wave" }, state);
    expect((det.data as { match_count: number }).match_count).toBe(1);
    expect(det.references[0].id).toBe("rec-1");
  });
});
