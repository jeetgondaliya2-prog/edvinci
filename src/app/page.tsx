"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Copy,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  Lightbulb,
  Receipt as ReceiptIcon,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  Wallet,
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
  const { data, loading, mutating, runDemoAction } = useWorkspace();

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-9 w-64" />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-24" />
          ))}
        </div>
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

  const kpis = [
    {
      label: "Total Expenses",
      value: formatMoney(analytics.totalExpenses, currency),
      sub: `${formatMoney(analytics.totalTax, currency)} converted tax`,
      icon: Wallet,
      tone: "indigo" as const,
    },
    {
      label: "Receipts Processed",
      value: String(analytics.receiptCount),
      sub: `${analytics.verifiedCount} human-verified`,
      icon: FileCheck2,
      tone: "sky" as const,
    },
    {
      label: "Pending Verification",
      value: String(analytics.pendingVerificationCount),
      sub:
        analytics.pendingVerificationCount > 0
          ? "Needs review or approval"
          : "All receipts verified",
      icon: ShieldAlert,
      tone: analytics.pendingVerificationCount > 0 ? ("amber" as const) : ("emerald" as const),
    },
    {
      label: "Potential Duplicates",
      value: String(analytics.duplicateCount),
      sub:
        analytics.duplicateCount > 0
          ? "Exact hash or fuzzy matches"
          : "No duplicates detected",
      icon: Copy,
      tone: analytics.duplicateCount > 0 ? ("rose" as const) : ("emerald" as const),
    },
    {
      label: "Average Expense",
      value: formatMoney(analytics.averageExpense, currency),
      sub: `Across ${analytics.receiptCount} receipt(s)`,
      icon: ReceiptIcon,
      tone: "neutral" as const,
    },
    {
      label: "Monthly Spending",
      value: formatMoney(analytics.currentMonthSpend, currency),
      sub:
        analytics.monthOverMonthPct !== null
          ? `${analytics.monthOverMonthPct > 0 ? "+" : ""}${analytics.monthOverMonthPct}% vs prior month`
          : "Latest active month",
      icon:
        analytics.monthOverMonthPct !== null && analytics.monthOverMonthPct < 0
          ? TrendingDown
          : TrendingUp,
      tone: "indigo" as const,
    },
  ];

  const recentAlerts = [
    ...receipts
      .filter((r) => r.warnings.some((w) => !w.resolved))
      .slice(0, 4)
      .map((r) => {
        const first = r.warnings.find((w) => !w.resolved)!;
        return {
          id: r.id,
          merchant: r.merchant_name || r.file_name,
          severity: first.severity,
          message: first.message,
          href: `/receipts/${r.id}`,
        };
      }),
    ...policy_violations
      .filter((v) => v.status === "open")
      .slice(0, 3)
      .map((v) => ({
        id: `v-${v.id}`,
        merchant: v.receipt_merchant,
        severity: "critical" as const,
        message: `${v.policy_name}: +${formatMoney(v.excess_amount, v.currency)} excess`,
        href: "/policies",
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
                Includes Demo Fixtures
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Real-time ledger metrics for {settings.company_name} in{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {currency}
            </span>
            . All totals derived strictly from stored receipts.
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
              Generate Report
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
          icon={<Sparkles className="h-5 w-5" />}
          title="Turn scattered receipts into a verified expense report"
          description="Upload JPG, PNG, or PDF receipts for live Groq multimodal AI extraction and historical Frankfurter FX conversion, or load the 7 labeled demo fixtures (INR, USD, EUR, JPY, blurry, duplicate, and missing-tax receipts) to explore immediately."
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
                {mutating ? "Loading Demo Fixtures..." : "Load Demo Dataset (7 Receipts)"}
              </Button>
            </>
          }
        />
      ) : null}

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {kpi.label}
                </span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--bg-elevated)] text-[var(--accent-text)]">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2.5 text-xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-1 truncate text-[11px] text-[var(--text-muted)]">
                {kpi.sub}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Insights + Alerts Row */}
      {receipts.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Intelligent Insights */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-[var(--accent-text)]" />
                <CardTitle>AI & Data-Grounded Spending Insights</CardTitle>
              </div>
              <Badge tone="indigo">Calculated from Ledger</Badge>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {analytics.insights.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Upload more receipts across dates to unlock automated insights.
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

          {/* Expense Alerts */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <CardTitle>Expense Alerts</CardTitle>
              </div>
              <Link
                href="/inbox?filter=pending"
                className="text-[11px] font-medium text-[var(--accent-text)] hover:underline"
              >
                Open Review Queue
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {recentAlerts.length === 0 ? (
                <p className="py-4 text-center text-xs text-emerald-400">
                  Zero unresolved alerts or policy violations.
                </p>
              ) : (
                recentAlerts.slice(0, 5).map((a) => (
                  <Link
                    key={a.id}
                    href={a.href}
                    className="flex items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 hover:border-[var(--border-strong)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {a.merchant}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-secondary)]">
                        {a.message}
                      </div>
                    </div>
                    <Badge
                      tone={
                        a.severity === "critical"
                          ? "rose"
                          : a.severity === "needs_review"
                          ? "orange"
                          : "amber"
                      }
                    >
                      {a.severity === "critical" ? "Critical" : "Review"}
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Primary Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Monthly Spending & Tax Trend</CardTitle>
            <span className="text-[11px] text-[var(--text-muted)]">
              Historical FX in {currency}
            </span>
          </CardHeader>
          <CardContent>
            <MonthlyTrendChart data={analytics.monthlyTrend} currency={currency} />
          </CardContent>
        </Card>

        <Card>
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
      </div>

      {/* Secondary Charts: Weekly, Comparison, Currency Dist, Top Merchants */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>Weekly Spending</CardTitle>
          </CardHeader>
          <CardContent>
            <WeeklySpendChart data={analytics.weeklyTrend} currency={currency} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Month-over-Month Category Comparison</CardTitle>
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
            <CardTitle>Currency Distribution</CardTitle>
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
                    ? Math.round((c.convertedTotal / analytics.totalExpenses) * 100)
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
          <CardContent className="space-y-2.5">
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
                View all expenses
              </Link>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                    <th className="px-4 py-2.5 font-medium">Merchant</th>
                    <th className="px-4 py-2.5 font-medium">Date</th>
                    <th className="px-4 py-2.5 font-medium">Category</th>
                    <th className="px-4 py-2.5 font-medium text-right">Original</th>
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
              <CardTitle>Recent Receipt Uploads</CardTitle>
              <Link
                href="/upload"
                className="text-xs font-medium text-[var(--accent-text)] hover:underline"
              >
                Upload more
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
