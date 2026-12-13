import Decimal from "decimal.js";
import Papa from "papaparse";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { AppDatabaseState, Receipt } from "@/lib/types";
import { roundMoney } from "@/lib/utils";

export interface ReportFilterOptions {
  startDate?: string;
  endDate?: string;
  category?: string;
  merchant?: string;
  currency?: string;
  verificationStatus?: string;
  memberId?: string;
  includeUnverified?: boolean;
  reportTitle?: string;
}

export interface ReportSummary {
  companyName: string;
  reportTitle: string;
  reportingPeriod: string;
  reportingCurrency: string;
  generatedAt: string;
  receiptCount: number;
  verifiedCount: number;
  unverifiedCount: number;
  duplicateCount: number;
  pendingFxCount: number;
  totalConverted: number;
  totalTaxConverted: number;
  categoryBreakdown: Array<{ category: string; count: number; total: number }>;
  merchantBreakdown: Array<{ merchant: string; count: number; total: number }>;
  duplicateWarnings: Array<{
    receiptId: string;
    merchant: string;
    date: string;
    status: string;
    confidence: number | null;
  }>;
  unverifiedWarnings: Array<{
    receiptId: string;
    merchant: string;
    date: string;
    verificationStatus: string;
    warningsCount: number;
    summary: string;
  }>;
  receipts: Receipt[];
}

function getEffectiveConverted(r: Receipt, reportingCurrency: string): number | null {
  if (r.converted_amount !== null) return r.converted_amount;
  if (
    r.original_amount !== null &&
    r.original_currency?.toUpperCase() === reportingCurrency.toUpperCase()
  ) {
    return r.original_amount;
  }
  return null;
}

function getEffectiveTaxConverted(r: Receipt, reportingCurrency: string): number {
  if (r.tax_amount === null) return 0;
  if (r.original_currency?.toUpperCase() === reportingCurrency.toUpperCase()) {
    return r.tax_amount;
  }
  if (r.exchange_rate !== null) {
    return roundMoney(
      new Decimal(r.tax_amount).times(r.exchange_rate).toNumber(),
      reportingCurrency
    );
  }
  return 0;
}

export function filterReceiptsForReport(
  state: AppDatabaseState,
  filters: ReportFilterOptions
): Receipt[] {
  let list = [...state.receipts];

  if (filters.startDate) {
    list = list.filter(
      (r) => r.receipt_date && r.receipt_date >= filters.startDate!
    );
  }
  if (filters.endDate) {
    list = list.filter(
      (r) => r.receipt_date && r.receipt_date <= filters.endDate!
    );
  }
  if (filters.category && filters.category !== "ALL") {
    list = list.filter(
      (r) => (r.category || "Uncategorized") === filters.category
    );
  }
  if (filters.merchant && filters.merchant.trim()) {
    const q = filters.merchant.trim().toLowerCase();
    list = list.filter((r) =>
      (r.merchant_name || r.file_name).toLowerCase().includes(q)
    );
  }
  if (filters.currency && filters.currency !== "ALL") {
    list = list.filter(
      (r) =>
        (r.original_currency || "").toUpperCase() ===
        filters.currency!.toUpperCase()
    );
  }
  if (filters.verificationStatus && filters.verificationStatus !== "ALL") {
    list = list.filter(
      (r) => r.verification_status === filters.verificationStatus
    );
  }
  if (filters.memberId && filters.memberId !== "ALL") {
    const allowedReceiptIds = new Set(
      state.expense_splits
        .filter(
          (s) =>
            s.paid_by_member_id === filters.memberId ||
            s.shares.some((sh) => sh.member_id === filters.memberId)
        )
        .map((s) => s.receipt_id)
    );
    list = list.filter((r) => allowedReceiptIds.has(r.id));
  }

  return list.sort((a, b) =>
    (b.receipt_date || b.created_at).localeCompare(a.receipt_date || a.created_at)
  );
}

export function buildReportSummary(
  state: AppDatabaseState,
  filters: ReportFilterOptions = {}
): ReportSummary {
  const reportingCurrency = state.settings.reporting_currency;
  const receipts = filterReceiptsForReport(state, filters);

  let totalConvertedDec = new Decimal(0);
  let totalTaxDec = new Decimal(0);
  let verifiedCount = 0;
  let unverifiedCount = 0;
  let duplicateCount = 0;
  let pendingFxCount = 0;

  const catMap = new Map<string, { count: number; total: Decimal }>();
  const merchMap = new Map<string, { count: number; total: Decimal }>();

  const duplicateWarnings: ReportSummary["duplicateWarnings"] = [];
  const unverifiedWarnings: ReportSummary["unverifiedWarnings"] = [];

  for (const r of receipts) {
    const conv = getEffectiveConverted(r, reportingCurrency);
    if (conv !== null) {
      totalConvertedDec = totalConvertedDec.plus(conv);
    } else if (r.original_amount !== null) {
      pendingFxCount++;
    }
    const taxConv = getEffectiveTaxConverted(r, reportingCurrency);
    totalTaxDec = totalTaxDec.plus(taxConv);

    if (r.verification_status === "verified") verifiedCount++;
    else {
      unverifiedCount++;
      const activeWarnings = r.warnings.filter((w) => !w.resolved);
      unverifiedWarnings.push({
        receiptId: r.id,
        merchant: r.merchant_name || r.file_name,
        date: r.receipt_date || "Missing",
        verificationStatus: r.verification_status,
        warningsCount: activeWarnings.length,
        summary:
          activeWarnings.map((w) => w.message).join("; ") ||
          "Awaiting human review & verification",
      });
    }

    if (
      r.duplicate_status === "exact_duplicate" ||
      r.duplicate_status === "likely_duplicate"
    ) {
      duplicateCount++;
      duplicateWarnings.push({
        receiptId: r.id,
        merchant: r.merchant_name || r.file_name,
        date: r.receipt_date || "Missing",
        status: r.duplicate_status,
        confidence: r.duplicate_confidence,
      });
    }

    const cat = r.category || "Uncategorized";
    const cEntry = catMap.get(cat) ?? { count: 0, total: new Decimal(0) };
    cEntry.count += 1;
    cEntry.total = cEntry.total.plus(conv ?? 0);
    catMap.set(cat, cEntry);

    const merch = r.merchant_name || "Unknown Merchant";
    const mEntry = merchMap.get(merch) ?? { count: 0, total: new Decimal(0) };
    mEntry.count += 1;
    mEntry.total = mEntry.total.plus(conv ?? 0);
    merchMap.set(merch, mEntry);
  }

  const dates = receipts
    .map((r) => r.receipt_date)
    .filter((d): d is string => Boolean(d))
    .sort();
  const periodStart = filters.startDate || dates[0] || "All Dates";
  const periodEnd = filters.endDate || dates[dates.length - 1] || "Present";

  return {
    companyName: state.settings.company_name,
    reportTitle:
      filters.reportTitle?.trim() ||
      `${state.settings.report_title_prefix} — ${reportingCurrency}`,
    reportingPeriod:
      filters.startDate || filters.endDate
        ? `${periodStart} to ${periodEnd}`
        : dates.length > 0
        ? `${dates[0]} to ${dates[dates.length - 1]}`
        : "All Recorded Receipts",
    reportingCurrency,
    generatedAt: new Date().toISOString(),
    receiptCount: receipts.length,
    verifiedCount,
    unverifiedCount,
    duplicateCount,
    pendingFxCount,
    totalConverted: roundMoney(totalConvertedDec.toNumber(), reportingCurrency),
    totalTaxConverted: roundMoney(totalTaxDec.toNumber(), reportingCurrency),
    categoryBreakdown: Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        count: v.count,
        total: roundMoney(v.total.toNumber(), reportingCurrency),
      }))
      .sort((a, b) => b.total - a.total),
    merchantBreakdown: Array.from(merchMap.entries())
      .map(([merchant, v]) => ({
        merchant,
        count: v.count,
        total: roundMoney(v.total.toNumber(), reportingCurrency),
      }))
      .sort((a, b) => b.total - a.total),
    duplicateWarnings,
    unverifiedWarnings,
    receipts,
  };
}

export function generateExpenseCsv(summary: ReportSummary): string {
  const rows: Array<Record<string, string | number>> = summary.receipts.map((r) => {
    const conv = getEffectiveConverted(r, summary.reportingCurrency);
    return {
      "Receipt ID": r.id,
      Merchant: r.merchant_name || "",
      "Receipt Date": r.receipt_date || "",
      "Original Amount":
        r.original_amount !== null ? r.original_amount.toFixed(2) : "",
      "Original Currency": r.original_currency || "",
      "Exchange Rate":
        r.exchange_rate !== null ? r.exchange_rate.toFixed(6) : "",
      "Applied Rate Date": r.applied_rate_date || "",
      "Converted Amount": conv !== null ? conv.toFixed(2) : "PENDING",
      "Reporting Currency": summary.reportingCurrency,
      Tax: r.tax_amount !== null ? r.tax_amount.toFixed(2) : "",
      Category: r.category || "Uncategorized",
      "Verification Status": r.verification_status,
      "Duplicate Status": r.duplicate_status,
      "Unresolved Warnings": r.warnings.filter((w) => !w.resolved).length,
    };
  });

  // Append clean summary totals footer row for spreadsheet verification
  rows.push({
    "Receipt ID": "TOTAL",
    Merchant: `${summary.receiptCount} receipts (${summary.verifiedCount} verified, ${summary.unverifiedCount} unverified/flagged)`,
    "Receipt Date": summary.reportingPeriod,
    "Original Amount": "",
    "Original Currency": "",
    "Exchange Rate": "",
    "Applied Rate Date": "",
    "Converted Amount": summary.totalConverted.toFixed(2),
    "Reporting Currency": summary.reportingCurrency,
    Tax: summary.totalTaxConverted.toFixed(2),
    Category: "",
    "Verification Status": "",
    "Duplicate Status": `${summary.duplicateCount} duplicate(s)`,
    "Unresolved Warnings": summary.unverifiedWarnings.reduce(
      (s, w) => s + w.warningsCount,
      0
    ),
  });

  return Papa.unparse(rows, { quotes: true });
}

function pdfMoney(value: number | null, currency: string): string {
  if (value === null || value === undefined) return "PENDING";
  const dec = currency.toUpperCase() === "JPY" ? 0 : 2;
  return `${currency.toUpperCase()} ${value.toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  })}`;
}

export function generateExpensePdfBuffer(summary: ReportSummary): Buffer {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text(summary.companyName, 14, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(199, 210, 254);
  doc.text(summary.reportTitle, 14, 21);

  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text(
    `Generated: ${summary.generatedAt.slice(0, 19).replace("T", " ")} UTC`,
    14,
    28
  );
  doc.text(
    `Reporting Currency: ${summary.reportingCurrency}   |   Period: ${summary.reportingPeriod}`,
    pageWidth - 14,
    28,
    { align: "right" }
  );

  // Executive KPI Summary Row
  let y = 42;
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Executive Summary", 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [
      [
        "Total Expenses",
        "Total Tax (Converted)",
        "Total Receipts",
        "Verified",
        "Unverified / Flagged",
        "Potential Duplicates",
      ],
    ],
    body: [
      [
        pdfMoney(summary.totalConverted, summary.reportingCurrency),
        pdfMoney(summary.totalTaxConverted, summary.reportingCurrency),
        String(summary.receiptCount),
        String(summary.verifiedCount),
        String(summary.unverifiedCount),
        String(summary.duplicateCount),
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
    bodyStyles: { fontSize: 9, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 8;

  // Category & Merchant Breakdowns
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Category Breakdown", 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [["Category", "Receipts", `Total (${summary.reportingCurrency})`]],
    body:
      summary.categoryBreakdown.length > 0
        ? summary.categoryBreakdown.map((c) => [
            c.category,
            String(c.count),
            pdfMoney(c.total, summary.reportingCurrency),
          ])
        : [["No categorized receipts", "0", pdfMoney(0, summary.reportingCurrency)]],
    theme: "striped",
    headStyles: { fillColor: [79, 70, 229], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 8;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Merchant Breakdown", 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [["Merchant", "Receipts", `Total (${summary.reportingCurrency})`]],
    body:
      summary.merchantBreakdown.length > 0
        ? summary.merchantBreakdown.slice(0, 12).map((m) => [
            m.merchant,
            String(m.count),
            pdfMoney(m.total, summary.reportingCurrency),
          ])
        : [["No merchants recorded", "0", pdfMoney(0, summary.reportingCurrency)]],
    theme: "striped",
    headStyles: { fillColor: [30, 41, 59], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 8;

  // Transaction Ledger
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Transaction Ledger (All Included Receipts)", 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [
      [
        "Date",
        "Merchant",
        "Category",
        "Original",
        "FX Rate",
        `Converted (${summary.reportingCurrency})`,
        "Status / Flags",
      ],
    ],
    body:
      summary.receipts.length > 0
        ? summary.receipts.map((r) => {
            const conv = getEffectiveConverted(r, summary.reportingCurrency);
            const flags: string[] = [r.verification_status.toUpperCase()];
            if (r.duplicate_status !== "none" && r.duplicate_status !== "resolved_not_duplicate") {
              flags.push("DUP");
            }
            if (r.is_demo) flags.push("DEMO");
            return [
              r.receipt_date || "Missing",
              r.merchant_name || r.file_name,
              r.category || "Uncategorized",
              r.original_amount !== null
                ? `${r.original_amount.toFixed(2)} ${r.original_currency || "?"}`
                : "Missing",
              r.exchange_rate !== null ? r.exchange_rate.toFixed(4) : "—",
              pdfMoney(conv, summary.reportingCurrency),
              flags.join(" · "),
            ];
          })
        : [["—", "No receipts match the current filter.", "—", "—", "—", "—", "—"]],
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    margin: { left: 14, right: 14 },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = (doc as any).lastAutoTable.finalY + 8;

  // Duplicate & Unverified Warnings Sections
  if (summary.duplicateWarnings.length > 0 || summary.unverifiedWarnings.length > 0) {
    if (y > 245) {
      doc.addPage();
      y = 18;
    }

    if (summary.duplicateWarnings.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(185, 28, 28);
      doc.text("Duplicate Warnings", 14, y);
      doc.setTextColor(15, 23, 42);
      y += 3;

      autoTable(doc, {
        startY: y,
        head: [["Receipt ID", "Merchant", "Date", "Duplicate Status", "Confidence"]],
        body: summary.duplicateWarnings.map((d) => [
          d.receiptId.slice(0, 8),
          d.merchant,
          d.date,
          d.status,
          d.confidence !== null ? `${d.confidence}%` : "—",
        ]),
        theme: "grid",
        headStyles: { fillColor: [185, 28, 28], fontSize: 8 },
        bodyStyles: { fontSize: 8 },
        margin: { left: 14, right: 14 },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      y = (doc as any).lastAutoTable.finalY + 7;
    }

    if (summary.unverifiedWarnings.length > 0) {
      if (y > 245) {
        doc.addPage();
        y = 18;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(180, 83, 9);
      doc.text("Unverified & Flagged Receipt Disclosures", 14, y);
      doc.setTextColor(15, 23, 42);
      y += 3;

      autoTable(doc, {
        startY: y,
        head: [["Receipt ID", "Merchant", "Date", "Status", "Warnings"]],
        body: summary.unverifiedWarnings.map((u) => [
          u.receiptId.slice(0, 8),
          u.merchant,
          u.date,
          u.verificationStatus,
          u.summary,
        ]),
        theme: "grid",
        headStyles: { fillColor: [217, 119, 6], fontSize: 8 },
        bodyStyles: { fontSize: 7.5 },
        margin: { left: 14, right: 14 },
      });
    }
  }

  // Footer pagination
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `ReceiptIQ Automated Financial Report  ·  Page ${p} of ${pageCount}`,
      pageWidth / 2,
      290,
      { align: "center" }
    );
  }

  const arrayBuffer = doc.output("arraybuffer");
  return Buffer.from(arrayBuffer);
}
