"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  Receipt as ReceiptIcon,
  RotateCcw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DuplicateBadge,
  EmptyState,
  ProcessingBadge,
  Skeleton,
  VerificationBadge,
} from "@/components/ui/primitives";
import {
  CategoryBreakdownChart,
  MonthComparisonChart,
  MonthlyTrendChart,
  WeeklySpendChart,
} from "@/components/charts/overview-charts";
import { formatDateShort, formatMoney } from "@/lib/utils";

export default function OverviewPage() {
  const { data, loading, mutating, runDemoAction, refreshWorkspace, notify } =
    useWorkspace();
  const [trendRange, setTrendRange] = useState<"all" | "3m">("all");
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-9 w-64" />
        </div>
        <Skeleton className="h-32" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      </div>
    );
  }

  const { analytics, receipts, policy_violations, settings } = data;
  const currency = analytics.reportingCurrency;
  const hasDemo = receipts.some((r) => r.is_demo);
  const verifiedPct =
    analytics.receiptCount > 0
      ? Math.round((analytics.verifiedCount / analytics.receiptCount) * 100)
      : 0;

  const trendData =
    trendRange === "3m"
      ? analytics.monthlyTrend.slice(-3)
      : analytics.monthlyTrend;

  const quickVerify = async (receiptId: string) => {
    setVerifyingId(receiptId);
    try {
      const res = await fetch(`/api/receipts/${receiptId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          verification_status: "verified",
          resolve_review_warnings: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Verification failed.");
      await refreshWorkspace();
      notify(
        json.receipt.verification_status === "verified"
          ? "Receipt verified."
          : "Critical fields still require review on the detail page.",
        json.receipt.verification_status === "verified" ? "success" : "info"
      );
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Quick verify failed.",
        "error"
      );
    } finally {
      setVerifyingId(null);
    }
  };

  const recentAlerts = [
    ...receipts
      .filter((r) => r.warnings.some((w) => !w.resolved))
      .slice(0, 4)
      .map((r) => {
        const first = r.warnings.find((w) => !w.resolved)!;
        const canQuickVerify =
          r.merchant_name &&
          r.receipt_date &&
          r.original_amount !== null &&
          r.duplicate_status !== "exact_duplicate";
        return {
          id: r.id,
          receiptId: r.id,
          merchant: r.merchant_name || r.file_name,
          severity: first.severity,
          message: first.message,
          href: `/receipts/${r.id}`,
          canQuickVerify: Boolean(canQuickVerify),
        };
      }),
    ...policy_violations
      .filter((v) => v.status === "open")
      .slice(0, 3)
      .map((v) => ({
        id: `v-${v.id}`,
        receiptId: null,
        merchant: v.receipt_merchant,
        severity: "critical" as const,
        message: `${v.policy_name}: +${formatMoney(v.excess_amount, v.currency)} excess`,
        href: "/policies",
        canQuickVerify: false,
      })),
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Financial Overview
            </h1>
            {hasDemo ? (
              <Badge tone="indigo">
                <FlaskConical className="h-3 w-3" />
                Demo Dataset Active
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {settings.company_name} · Reporting currency{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {currency}
            </span>{" "}
            · Press{" "}
            <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1 py-0.5 font-mono text-[10px]">
              Ctrl+K
            </kbd>{" "}
            to search or jump anywhere
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {receipts.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={mutating}
              onClick={() => runDemoAction("load")}
              title="Reset/load the 7 labeled demonstration receipts"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {hasDemo ? "Reset Demo" : "Load Demo"}
            </Button>
          ) : null}
          <Link href="/reports">
            <Button variant="secondary" size="sm">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Reports
            </Button>
          </Link>
          <Link href="/upload">
            <Button variant="primary" size="sm">
              <UploadCloud className="h-3.5 w-3.5" />
              Upload Receipts
            </Button>
          </Link>
        </div>
      </div>

      {/* Onboarding Empty State */}
      {receipts.length === 0 ? (
        <EmptyState
          icon={<ReceiptIcon className="h-5 w-5" />}
          title="Turn scattered receipts into a verified expense report"
          description="Upload JPG, PNG, or PDF receipts for Groq multimodal extraction and historical Frankfurter FX conversion, add a manual entry in Expenses, or load the 7 labeled demo fixtures (INR, USD, EUR, JPY, blurry, duplicate, and missing-tax)."
          actions={
            <>
              <Link href="/upload">
                <Button variant="primary" size="lg">
                  <UploadCloud className="h-4 w-4" />
                  Upload Receipts
                </Button>
              </Link>
              <Button
                variant="secondary"
                size="lg"
                disabled={mutating}
                onClick={() => runDemoAction("load")}
              >
                <FlaskConical className="h-4 w-4" />
                {mutating
                  ? "Loading Demo Fixtures..."
                  : "Load Demo Dataset (7 Receipts)"}
              </Button>
              <Link href="/expenses">
                <Button variant="outline" size="lg">
                  Add Manual Expense
                </Button>
              </Link>
            </>
          }
        />
      ) : null}

      {/* Executive Summary Strip */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* Primary Hero Ledger Metric */}
          <div className="p-5 lg:col-span-4">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>Net Tracked Expenses</span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                {currency}
              </span>
            </div>
            <div className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
              {formatMoney(analytics.totalExpenses, currency)}
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
              <span>
                Converted tax: {formatMoney(analytics.totalTax, currency)}
              </span>
              {analytics.pendingFxCount > 0 ? (
                <span className="text-amber-500">
                  {analytics.pendingFxCount} FX pending
                </span>
              ) : null}
            </div>
            <div className="mt-4 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-secondary)]">
                  Verification completeness
                </span>
                <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                  {analytics.verifiedCount}/{analytics.receiptCount} ({verifiedPct}%)
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${verifiedPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Segmented KPI Grid */}
          <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border-subtle)] sm:grid-cols-3 lg:col-span-8 lg:grid-cols-5 lg:divide-y-0">
            <div className="p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Receipts</span>
                <FileCheck2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <div className="mt-3">
                <div className="text-xl font-semibold tabular-nums">
                  {analytics.receiptCount}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {analytics.verifiedCount} verified
                </div>
              </div>
            </div>

            <Link
              href="/inbox?filter=pending"
              className="p-4 flex flex-col justify-between hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Needs Review</span>
                <ShieldAlert
                  className={`h-3.5 w-3.5 ${
                    analytics.pendingVerificationCount > 0
                      ? "text-amber-500"
                      : "text-emerald-500"
                  }`}
                />
              </div>
              <div className="mt-3">
                <div className="text-xl font-semibold tabular-nums">
                  {analytics.pendingVerificationCount}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {analytics.pendingVerificationCount > 0
                    ? "Open triage queue"
                    : "Queue clear"}
                </div>
              </div>
            </Link>

            <Link
              href="/inbox?filter=duplicates"
              className="p-4 flex flex-col justify-between hover:bg-[var(--bg-subtle)] transition-colors"
            >
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Duplicates</span>
                <Copy
                  className={`h-3.5 w-3.5 ${
                    analytics.duplicateCount > 0
                      ? "text-rose-500"
                      : "text-emerald-500"
                  }`}
                />
              </div>
              <div className="mt-3">
                <div className="text-xl font-semibold tabular-nums">
                  {analytics.duplicateCount}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Hash & fuzzy checks
                </div>
              </div>
            </Link>

            <div className="p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Avg Receipt</span>
                <ReceiptIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </div>
              <div className="mt-3">
                <div className="text-lg font-semibold tabular-nums">
                  {formatMoney(analytics.averageExpense, currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Per convertible item
                </div>
              </div>
            </div>

            <div className="p-4 flex flex-col justify-between col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Monthly Spend</span>
                {analytics.monthOverMonthPct !== null &&
                analytics.monthOverMonthPct < 0 ? (
                  <TrendingDown className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                )}
              </div>
              <div className="mt-3">
                <div className="text-lg font-semibold tabular-nums">
                  {formatMoney(analytics.currentMonthSpend, currency)}
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  {analytics.monthOverMonthPct !== null
                    ? `${analytics.monthOverMonthPct > 0 ? "+" : ""}${analytics.monthOverMonthPct}% vs prior`
                    : "Latest month"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Primary Charts & Triage */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Monthly Spending & Tax Trend</CardTitle>
              <p className="text-[11px] text-[var(--text-muted)]">
                Historical FX conversion in {currency}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[11px]">
              <button
                onClick={() => setTrendRange("all")}
                className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                  trendRange === "all"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                All
              </button>
              <button
                onClick={() => setTrendRange("3m")}
                className={`rounded-md px-2 py-1 font-medium cursor-pointer ${
                  trendRange === "3m"
                    ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Last 3M
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <MonthlyTrendChart data={trendData} currency={currency} />
          </CardContent>
        </Card>

        {/* Actionable Triage Queue */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <CardTitle>Action Queue ({recentAlerts.length})</CardTitle>
            </div>
            <Link
              href="/inbox?filter=pending"
              className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
            >
              Open Inbox
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {recentAlerts.length === 0 ? (
              <div className="flex h-52 flex-col items-center justify-center text-center">
                <CheckCircle2 className="mb-2 h-6 w-6 text-emerald-500" />
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  All checks reconciled
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  No unresolved warnings or policy violations.
                </p>
              </div>
            ) : (
              recentAlerts.slice(0, 5).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5"
                >
                  <Link href={a.href} className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          a.severity === "critical"
                            ? "bg-rose-500"
                            : "bg-amber-500"
                        }`}
                      />
                      <span className="truncate text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)]">
                        {a.merchant}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate pl-3.5 text-[11px] text-[var(--text-secondary)]">
                      {a.message}
                    </div>
                  </Link>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {a.canQuickVerify && a.receiptId ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={verifyingId === a.receiptId}
                        onClick={() => quickVerify(a.receiptId!)}
                      >
                        Verify
                      </Button>
                    ) : null}
                    <Link href={a.href}>
                      <Button variant="ghost" size="sm">
                        Inspect
                      </Button>
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Category & Insights Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Spending by Category</CardTitle>
            <span className="text-[11px] text-[var(--text-muted)]">
              {analytics.spendingByCategory.length} categories
            </span>
          </CardHeader>
          <CardContent>
            <CategoryBreakdownChart
              data={analytics.spendingByCategory}
              currency={currency}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Ledger Observations</CardTitle>
            <span className="text-[11px] text-[var(--text-muted)]">
              Computed from stored receipts
            </span>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {analytics.insights.length === 0 ? (
              <p className="col-span-2 py-8 text-center text-xs text-[var(--text-muted)]">
                Add receipts across categories or dates to surface automated spending patterns.
              </p>
            ) : (
              analytics.insights.map((ins) => (
                <Link
                  key={ins.id}
                  href={ins.href || "/analytics"}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 hover:border-[var(--border-strong)] transition-colors"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {ins.title}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {ins.detail}
                    </p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Secondary Charts: Weekly, Comparison, Currency Dist, Top Merchants */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>Weekly Cadence</CardTitle>
          </CardHeader>
          <CardContent>
            <WeeklySpendChart data={analytics.weeklyTrend} currency={currency} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Period Category Comparison</CardTitle>
          </CardHeader>
          <CardContent>
            <MonthComparisonChart
              data={analytics.expenseComparison}
              currency={currency}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Currency Exposure</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.currencyDistribution.length === 0 ? (
              <div className="flex h-44 items-center justify-center text-xs text-[var(--text-muted)]">
                No currencies recorded yet.
              </div>
            ) : (
              analytics.currencyDistribution.map((c) => {
                const share =
                  analytics.totalExpenses > 0
                    ? Math.round(
                        (c.convertedTotal / analytics.totalExpenses) * 100
                      )
                    : 0;
                return (
                  <div key={c.currency} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {c.currency}{" "}
                        <span className="text-[11px] font-normal text-[var(--text-muted)]">
                          ({c.count})
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                        {formatMoney(c.convertedTotal, currency)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent)]"
                        style={{ width: `${Math.min(100, Math.max(4, share))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Top Merchants</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.topMerchants.length === 0 ? (
              <div className="flex h-44 items-center justify-center text-xs text-[var(--text-muted)]">
                No merchant spend recorded yet.
              </div>
            ) : (
              analytics.topMerchants.slice(0, 5).map((m, idx) => (
                <div
                  key={m.merchant}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {idx + 1}. {m.merchant}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {m.count} receipt(s)
                    </div>
                  </div>
                  <div className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums shrink-0">
                    {formatMoney(m.amount, currency)}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Transactions & Recent Uploads */}
      {receipts.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Recent Transactions</CardTitle>
              <Link
                href="/expenses"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Open full ledger
              </Link>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="px-4 py-2.5 font-medium">Merchant</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium text-right">
                      Original
                    </th>
                    <th className="px-4 py-2.5 font-medium text-right">
                      Converted ({currency})
                    </th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {receipts.slice(0, 7).map((r) => (
                    <tr
                      key={r.id}
                      className="hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <td className="px-4 py-2.5">
                        <Link
                          href={`/receipts/${r.id}`}
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                        >
                          {r.merchant_name || r.file_name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {r.is_demo ? <Badge tone="indigo">Demo</Badge> : null}
                          <DuplicateBadge
                            status={r.duplicate_status}
                            confidence={r.duplicate_confidence}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDateShort(r.receipt_date)}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)]">
                        {r.category || "Uncategorized"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {r.original_amount !== null
                          ? formatMoney(
                              r.original_amount,
                              r.original_currency || currency
                            )
                          : "Missing"}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-medium text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                        {r.converted_amount !== null
                          ? formatMoney(r.converted_amount, currency)
                          : r.conversion_status === "pending"
                          ? "Pending FX"
                          : "—"}
                      </td>
                      <td className="px-4 py-2.5">
                        <VerificationBadge status={r.verification_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Recent Receipt Documents</CardTitle>
              <Link
                href="/upload"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Upload
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {receipts.slice(0, 6).map((r) => (
                <Link
                  key={r.id}
                  href={`/receipts/${r.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 hover:border-[var(--border-strong)]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {r.file_name}
                    </div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      Confidence {r.extraction_confidence.overall}% ·{" "}
                      {r.detected_language || "Auto"}
                    </div>
                  </div>
                  <ProcessingBadge status={r.processing_status} />
                </Link>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
