"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
  VerificationBadge,
} from "@/components/ui/primitives";
import { EXPENSE_CATEGORIES } from "@/lib/types";
import type { ReportSummary } from "@/lib/reports/generator";
import { formatDateShort, formatMoney } from "@/lib/utils";

export default function ReportsPage() {
  const { data } = useWorkspace();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [category, setCategory] = useState("ALL");
  const [merchant, setMerchant] = useState("");
  const [currency, setCurrency] = useState("ALL");
  const [verificationStatus, setVerificationStatus] = useState("ALL");
  const [memberId, setMemberId] = useState("ALL");
  const [reportTitle, setReportTitle] = useState("");

  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(true);

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    if (startDate) sp.set("startDate", startDate);
    if (endDate) sp.set("endDate", endDate);
    if (category !== "ALL") sp.set("category", category);
    if (merchant.trim()) sp.set("merchant", merchant.trim());
    if (currency !== "ALL") sp.set("currency", currency);
    if (verificationStatus !== "ALL")
      sp.set("verificationStatus", verificationStatus);
    if (memberId !== "ALL") sp.set("memberId", memberId);
    if (reportTitle.trim()) sp.set("reportTitle", reportTitle.trim());
    return sp.toString();
  }, [
    category,
    currency,
    endDate,
    memberId,
    merchant,
    reportTitle,
    startDate,
    verificationStatus,
  ]);

  useEffect(() => {
    let active = true;
    fetch(
      `/api/reports/export?format=json${queryString ? `&${queryString}` : ""}`,
      { cache: "no-store" }
    )
      .then(async (res) => {
        const json = await res.json();
        return { ok: res.ok, json };
      })
      .then(({ ok, json }) => {
        if (!active) return;
        if (ok) setSummary(json.summary);
        setLoadingPreview(false);
      })
      .catch(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [queryString, data?.receipts, data?.settings.reporting_currency]);

  const availableCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const r of data?.receipts ?? []) {
      if (r.original_currency) set.add(r.original_currency);
    }
    return Array.from(set).sort();
  }, [data]);

  const csvHref = `/api/reports/export?format=csv${
    queryString ? `&${queryString}` : ""
  }`;
  const pdfHref = `/api/reports/export?format=pdf${
    queryString ? `&${queryString}` : ""
  }`;

  const reportingCurrency =
    summary?.reportingCurrency || data?.settings.reporting_currency || "INR";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Expense Reports & Financial Exports
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Generate audit-ready CSV spreadsheets and formatted PDF executive financial reports. Unverified or flagged receipts are transparently disclosed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href={csvHref}>
            <Button variant="secondary" size="sm">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Download CSV
            </Button>
          </a>
          <a href={pdfHref}>
            <Button variant="primary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Download PDF Report
            </Button>
          </a>
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[var(--accent-text)]" />
            <CardTitle>Report Filters & Customization</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStartDate("");
              setEndDate("");
              setCategory("ALL");
              setMerchant("");
              setCurrency("ALL");
              setVerificationStatus("ALL");
              setMemberId("ALL");
              setReportTitle("");
            }}
          >
            Reset Filters
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Report Title (Optional)
            </label>
            <Input
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              placeholder="Q4 Business Travel Report"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Start Date
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              End Date
            </label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Category
            </label>
            <Select
              className="w-full"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Merchant Contains
            </label>
            <Input
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g. Coffee, Berlin..."
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Original Currency
            </label>
            <Select
              className="w-full"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              <option value="ALL">All Currencies</option>
              {availableCurrencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Verification Status
            </label>
            <Select
              className="w-full"
              value={verificationStatus}
              onChange={(e) => setVerificationStatus(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="verified">Verified Only</option>
              <option value="needs_review">Needs Review</option>
              <option value="flagged">Critical Issue</option>
              <option value="unverified">Unverified</option>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
              Team Member (Assigned Split)
            </label>
            <Select
              className="w-full"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
            >
              <option value="ALL">All Members</option>
              {(data?.team_members ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Live Report Preview */}
      {summary ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--accent-text)]" />
              <div>
                <CardTitle>{summary.reportTitle}</CardTitle>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {summary.companyName} · Period: {summary.reportingPeriod} · Currency:{" "}
                  {reportingCurrency}
                </p>
              </div>
            </div>
            {loadingPreview ? (
              <Badge tone="neutral">Refreshing...</Badge>
            ) : (
              <Badge tone="emerald">Totals Verified with Decimal Math</Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Total Spend</div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums">
                  {formatMoney(summary.totalConverted, reportingCurrency)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Total Tax</div>
                <div className="mt-1 font-mono text-sm font-bold tabular-nums">
                  {formatMoney(summary.totalTaxConverted, reportingCurrency)}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Receipts</div>
                <div className="mt-1 text-sm font-bold tabular-nums">
                  {summary.receiptCount}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Verified</div>
                <div className="mt-1 text-sm font-bold text-emerald-400 tabular-nums">
                  {summary.verifiedCount}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">
                  Unverified / Flagged
                </div>
                <div className="mt-1 text-sm font-bold text-amber-400 tabular-nums">
                  {summary.unverifiedCount}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[10px] text-[var(--text-muted)]">Duplicates</div>
                <div className="mt-1 text-sm font-bold text-rose-400 tabular-nums">
                  {summary.duplicateCount}
                </div>
              </div>
            </div>

            {/* Category Quick Export & Breakdown */}
            {summary.categoryBreakdown.length > 0 ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
                  <div className="mb-2 text-xs font-semibold">
                    Category Breakdown (Click PDF to export category-only report)
                  </div>
                  <div className="space-y-1.5">
                    {summary.categoryBreakdown.map((c) => (
                      <div
                        key={c.category}
                        className="flex items-center justify-between rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
                      >
                        <span>
                          {c.category}{" "}
                          <span className="text-[var(--text-muted)]">({c.count})</span>
                        </span>
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-semibold tabular-nums">
                            {formatMoney(c.total, reportingCurrency)}
                          </span>
                          <a
                            href={`/api/reports/export?format=pdf&category=${encodeURIComponent(
                              c.category
                            )}${
                              startDate ? `&startDate=${encodeURIComponent(startDate)}` : ""
                            }${endDate ? `&endDate=${encodeURIComponent(endDate)}` : ""}${
                              currency !== "ALL"
                                ? `&currency=${encodeURIComponent(currency)}`
                                : ""
                            }${
                              verificationStatus !== "ALL"
                                ? `&verificationStatus=${encodeURIComponent(
                                    verificationStatus
                                  )}`
                                : ""
                            }`}
                            className="text-[11px] text-[var(--accent-text)] hover:underline"
                          >
                            PDF
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] p-3.5">
                  <div className="mb-2 text-xs font-semibold">
                    Merchant Breakdown
                  </div>
                  <div className="space-y-1.5">
                    {summary.merchantBreakdown.slice(0, 6).map((m) => (
                      <div
                        key={m.merchant}
                        className="flex items-center justify-between rounded-lg bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
                      >
                        <span className="truncate">
                          {m.merchant}{" "}
                          <span className="text-[var(--text-muted)]">({m.count})</span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatMoney(m.total, reportingCurrency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}

            {/* Warnings Disclosure */}
            {summary.duplicateWarnings.length > 0 ||
            summary.unverifiedWarnings.length > 0 ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  Audit Disclosures Included in Report Exports
                </div>
                <p className="mt-1 text-[11px] text-amber-200/80">
                  {summary.duplicateWarnings.length} duplicate warning(s) and{" "}
                  {summary.unverifiedWarnings.length} unverified/flagged receipt(s) are explicitly listed in both CSV and PDF exports.
                </p>
              </div>
            ) : null}

            {/* Preview Table */}
            <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11px] text-[var(--text-muted)]">
                    <th className="px-3 py-2.5">Merchant</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Category</th>
                    <th className="px-3 py-2.5 text-right">Original</th>
                    <th className="px-3 py-2.5 text-right">Rate</th>
                    <th className="px-3 py-2.5 text-right">
                      Converted ({reportingCurrency})
                    </th>
                    <th className="px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {summary.receipts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-6 text-center text-[var(--text-muted)]"
                      >
                        No receipts match the current filter criteria.
                      </td>
                    </tr>
                  ) : (
                    summary.receipts.map((r) => (
                      <tr key={r.id} className="hover:bg-[var(--bg-subtle)]">
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/receipts/${r.id}`}
                            className="font-medium hover:text-[var(--accent-text)]"
                          >
                            {r.merchant_name || r.file_name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {formatDateShort(r.receipt_date)}
                        </td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">
                          {r.category || "Uncategorized"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {r.original_amount !== null
                            ? formatMoney(
                                r.original_amount,
                                r.original_currency || reportingCurrency
                              )
                            : "Missing"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                          {r.exchange_rate !== null
                            ? r.exchange_rate.toFixed(4)
                            : "—"}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums">
                          {r.converted_amount !== null
                            ? formatMoney(r.converted_amount, reportingCurrency)
                            : "Pending"}
                        </td>
                        <td className="px-3 py-2.5">
                          <VerificationBadge status={r.verification_status} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
