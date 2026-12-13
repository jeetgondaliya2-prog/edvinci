import { describe, expect, it } from "vitest";
import { evaluatePolicies } from "@/lib/policies/engine";
import {
  buildEqualSplitShares,
  computeSettlementSummary,
  validateCustomSplitShares,
} from "@/lib/splitting/engine";
import { computeAnalytics } from "@/lib/analytics/engine";
import {
  buildReportSummary,
  generateExpenseCsv,
  generateExpensePdfBuffer,
} from "@/lib/reports/generator";
import type { AppDatabaseState, Receipt } from "@/lib/types";

function makeBaseState(receipts: Receipt[]): AppDatabaseState {
  const now = "2026-12-01T00:00:00Z";
  return {
    settings: {
      company_name: "ReceiptIQ Labs",
      report_title_prefix: "Expense Report",
      reporting_currency: "INR",
      user_name: "Tester",
      user_email: "test@receiptiq.dev",
    },
    receipts,
    exchange_rates: [],
    policies: [
      {
        id: "pol-meal",
        name: "Meal Cap",
        description: "Max 1500 INR",
        policy_type: "category_limit",
        category: "Meals & Dining",
        max_amount: 1500,
        currency: "INR",
        is_active: true,
        created_at: now,
        updated_at: now,
      },
    ],
    policy_violations: [],
    team_members: [
      {
        id: "m1",
        name: "Aarav",
        email: "a@r.dev",
        role: "Lead",
        department: "Eng",
        avatar_color: "#6366F1",
        created_at: now,
      },
      {
        id: "m2",
        name: "Maya",
        email: "m@r.dev",
        role: "Ops",
        department: "Ops",
        avatar_color: "#0EA5E9",
        created_at: now,
      },
      {
        id: "m3",
        name: "Elena",
        email: "e@r.dev",
        role: "Design",
        department: "Design",
        avatar_color: "#10B981",
        created_at: now,
      },
    ],
    expense_splits: [],
    audit_logs: [],
  };
}

function sampleReceipt(id: string, merchant: string, amount: number, category: string, verified = true): Receipt {
  return {
    id,
    user_id: null,
    file_name: `${id}.png`,
    file_mime_type: "image/png",
    file_size: 1000,
    file_hash: `hash-${id}`,
    file_path: `local:${id}.png`,
    merchant_name: merchant,
    merchant_address: null,
    receipt_date: "2026-11-18",
    receipt_time: null,
    invoice_number: null,
    payment_method: null,
    original_amount: amount,
    original_currency: "INR",
    subtotal: amount * 0.9,
    tax_amount: amount * 0.1,
    converted_amount: amount,
    reporting_currency: "INR",
    exchange_rate: 1,
    applied_rate_date: "2026-11-18",
    exchange_rate_source: "Identity (1:1)",
    conversion_status: "same_currency",
    category,
    detected_language: "English",
    image_quality: "clear",
    processing_status: verified ? "verified" : "needs_review",
    verification_status: verified ? "verified" : "needs_review",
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
    warnings: verified
      ? []
      : [
          {
            id: "w1",
            code: "TOTAL_MISMATCH",
            severity: "needs_review",
            message: "Needs review",
            detail: "Check totals",
            resolved: false,
          },
        ],
    notes: null,
    error_message: null,
    line_items: [],
    created_at: "2026-11-18T10:00:00Z",
    updated_at: "2026-11-18T10:00:00Z",
  };
}

describe("Policies, Expense Splitting, Analytics, CSV & PDF Exports", () => {
  it("flags policy violation accurately in backend logic", () => {
    const r1 = sampleReceipt("r1", "Third Wave Coffee", 1843.04, "Meals & Dining");
    const state = makeBaseState([r1]);
    const violations = evaluatePolicies(state);
    expect(violations).toHaveLength(1);
    expect(violations[0].allowed_amount).toBe(1500);
    expect(violations[0].excess_amount).toBe(343.04);
  });

  it("reconciles equal split cent remainders and computes settlements", () => {
    const shares = buildEqualSplitShares(
      100,
      "INR",
      [
        { member_id: "m1", member_name: "Aarav" },
        { member_id: "m2", member_name: "Maya" },
        { member_id: "m3", member_name: "Elena" },
      ],
      "m1"
    );
    const sum = shares.reduce((s, sh) => s + sh.amount, 0);
    expect(sum).toBe(100);
    expect(shares[0].amount).toBe(33.34);
    expect(shares[1].amount).toBe(33.33);
    expect(shares[2].amount).toBe(33.33);

    const state = makeBaseState([]);
    const settlements = computeSettlementSummary(
      [
        {
          id: "sp1",
          receipt_id: "r1",
          paid_by_member_id: "m1",
          split_mode: "equal",
          total_amount: 100,
          currency: "INR",
          shares,
          updated_at: "2026-12-01T00:00:00Z",
        },
      ],
      state.team_members,
      "INR"
    );
    expect(settlements.transfers).toHaveLength(2);
    expect(settlements.transfers.reduce((s, t) => s + t.amount, 0)).toBeCloseTo(66.66, 2);

    expect(() =>
      validateCustomSplitShares(
        100,
        "INR",
        [
          { member_id: "m1", member_name: "Aarav", amount: 50 },
          { member_id: "m2", member_name: "Maya", amount: 40 },
        ],
        "m1"
      )
    ).toThrow();
  });

  it("generates accurate analytics, CSV, and valid PDF without hiding unverified receipts", () => {
    const r1 = sampleReceipt("r1", "Third Wave Coffee", 1843.04, "Meals & Dining", true);
    const r2 = sampleReceipt("r2", "Metro Cab", 500, "Travel & Transport", false);
    const state = makeBaseState([r1, r2]);
    const analytics = computeAnalytics(state);
    expect(analytics.totalExpenses).toBe(2343.04);
    expect(analytics.verifiedCount).toBe(1);
    expect(analytics.pendingVerificationCount).toBe(1);

    const summary = buildReportSummary(state);
    expect(summary.totalConverted).toBe(2343.04);
    expect(summary.unverifiedWarnings).toHaveLength(1);

    const csv = generateExpenseCsv(summary);
    expect(csv).toContain("Third Wave Coffee");
    expect(csv).toContain("Metro Cab");
    expect(csv).toContain("2343.04");
    expect(csv).toContain("needs_review");

    const pdf = generateExpensePdfBuffer(summary);
    expect(pdf.slice(0, 5).toString("utf8")).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });
});
