"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRightLeft,
  BarChart3,
  Globe,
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
  EmptyState,
  Input,
  Select,
} from "@/components/ui/primitives";
import {
  CategoryBreakdownChart,
  MonthComparisonChart,
  MonthlyTrendChart,
  WeeklySpendChart,
} from "@/components/charts/overview-charts";
import { REPORTING_CURRENCIES } from "@/lib/types";
import { formatMoney } from "@/lib/utils";

export default function AnalyticsPage() {
  const { data, refreshWorkspace } = useWorkspace();
  const [fxAmount, setFxAmount] = useState("100");
  const [fxFrom, setFxFrom] = useState("USD");
  const [fxTo, setFxTo] = useState("INR");
  const [fxDate, setFxDate] = useState("2026-11-20");
  const [fxLoading, setFxLoading] = useState(false);
  const [fxResult, setFxResult] = useState<{
    convertedAmount: number;
    rate: number;
    appliedDate: string;
    source: string;
    cached: boolean;
  } | null>(null);
  const [fxError, setFxError] = useState<string | null>(null);

  if (!data) return null;

  const { analytics, receipts, exchange_rates } = data;
  const currency = analytics.reportingCurrency;

  const runFxLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setFxLoading(true);
    setFxError(null);
    try {
      const sp = new URLSearchParams({
        amount: fxAmount || "1",
        from: fxFrom,
        to: fxTo,
        date: fxDate,
      });
      const res = await fetch(`/api/fx/convert?${sp.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "FX lookup failed.");
      setFxResult(json);
      if (!json.cached) await refreshWorkspace();
    } catch (err) {
      setFxError(err instanceof Error ? err.message : "FX lookup failed.");
      setFxResult(null);
    } finally {
      setFxLoading(false);
    }
  };

  // Deterministic outlier detection (> 2x average expense)
  const anomalies =
    analytics.averageExpense > 0
      ? receipts.filter(
          (r) =>
            r.converted_amount !== null &&
            r.converted_amount > analytics.averageExpense * 2
        )
      : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Expense Analytics & Forecasting
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Category intelligence, historical FX distribution, anomaly detection, and multi-month spending forecasts in {currency}.
          </p>
        </div>
        <Link href="/reports">
          <Button variant="primary" size="sm">
            Export Report
          </Button>
        </Link>
      </div>

      {receipts.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="No analytics available yet"
          description="Upload receipts or load the demo dataset to explore spending trends, anomalies, and currency breakdowns."
          actions={
            <Link href="/upload">
              <Button variant="primary">
                <UploadCloud className="h-3.5 w-3.5" />
                Upload Receipts
              </Button>
            </Link>
          }
        />
      ) : (
        <>
          {/* Forecast & Summary Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Cumulative Total</span>
                <TrendingUp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              </div>
              <div className="mt-2 text-xl font-semibold tabular-nums">
                {formatMoney(analytics.totalExpenses, currency)}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                Tax share:{" "}
                {analytics.totalExpenses > 0
                  ? `${((analytics.totalTax / analytics.totalExpenses) * 100).toFixed(
                      1
                    )}%`
                  : "0%"}
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Next-Month Run-Rate Forecast</span>
                <Activity className="h-3.5 w-3.5 text-emerald-400" />
              </div>
              <div className="mt-2 text-xl font-semibold tabular-nums">
                {analytics.forecastNextMonth !== null
                  ? formatMoney(analytics.forecastNextMonth, currency)
                  : "Need 2+ months"}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                Rolling 3-month historical average
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>Currencies Tracked</span>
                <Globe className="h-3.5 w-3.5 text-sky-400" />
              </div>
              <div className="mt-2 text-xl font-semibold tabular-nums">
                {analytics.currencyDistribution.length}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                {exchange_rates.length} cached historical FX rate(s)
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                <span>High-Spend Outliers (&gt;2x avg)</span>
              </div>
              <div className="mt-2 text-xl font-semibold tabular-nums">
                {anomalies.length}
              </div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                Avg expense: {formatMoney(analytics.averageExpense, currency)}
              </div>
            </Card>
          </div>

          {/* Interactive Historical FX Converter */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="h-4 w-4 text-[var(--accent-text)]" />
                <CardTitle>Historical Exchange Rate Lookup (Frankfurter API)</CardTitle>
              </div>
              <span className="text-[11px] text-[var(--text-muted)]">
                Queries actual historical central-bank rates &amp; caches results
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              <form
                onSubmit={runFxLookup}
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-5"
              >
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fxAmount}
                  onChange={(e) => setFxAmount(e.target.value)}
                  placeholder="Amount"
                />
                <Select
                  value={fxFrom}
                  onChange={(e) => setFxFrom(e.target.value)}
                >
                  {REPORTING_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      From: {c}
                    </option>
                  ))}
                </Select>
                <Select value={fxTo} onChange={(e) => setFxTo(e.target.value)}>
                  {REPORTING_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      To: {c}
                    </option>
                  ))}
                </Select>
                <Input
                  type="date"
                  value={fxDate}
                  onChange={(e) => setFxDate(e.target.value)}
                />
                <Button type="submit" variant="primary" disabled={fxLoading}>
                  {fxLoading ? "Converting..." : "Convert Historical"}
                </Button>
              </form>
              {fxError ? (
                <p className="text-xs text-rose-500">{fxError}</p>
              ) : null}
              {fxResult ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
                  <span>
                    <strong className="font-mono">
                      {formatMoney(Number(fxAmount || 0), fxFrom)}
                    </strong>{" "}
                    on {fxDate} ={" "}
                    <strong className="font-mono text-[var(--accent-text)]">
                      {formatMoney(fxResult.convertedAmount, fxTo)}
                    </strong>
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Rate: {fxResult.rate.toFixed(6)} · Applied Date:{" "}
                    {fxResult.appliedDate} · {fxResult.source}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Monthly Spend & Tax Trajectory</CardTitle>
              </CardHeader>
              <CardContent>
                <MonthlyTrendChart data={analytics.monthlyTrend} currency={currency} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Category Concentration</CardTitle>
              </CardHeader>
              <CardContent>
                <CategoryBreakdownChart
                  data={analytics.spendingByCategory}
                  currency={currency}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Weekly Spend Cadence</CardTitle>
              </CardHeader>
              <CardContent>
                <WeeklySpendChart data={analytics.weeklyTrend} currency={currency} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Period-over-Period Category Comparison</CardTitle>
              </CardHeader>
              <CardContent>
                <MonthComparisonChart
                  data={analytics.expenseComparison}
                  currency={currency}
                />
              </CardContent>
            </Card>
          </div>

          {/* Anomalies + Historical FX Cache */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Spending Anomaly Inspection (&gt;2x Mean)</CardTitle>
                <Badge tone={anomalies.length > 0 ? "amber" : "emerald"}>
                  {anomalies.length} detected
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {anomalies.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No single receipt exceeds 2× your average expense ({formatMoney(analytics.averageExpense, currency)}).
                  </p>
                ) : (
                  anomalies.map((r) => (
                    <Link
                      key={r.id}
                      href={`/receipts/${r.id}`}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs hover:border-[var(--border-strong)]"
                    >
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">
                          {r.merchant_name || r.file_name}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {r.receipt_date} · {r.category}
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-amber-400 tabular-nums">
                        {formatMoney(r.converted_amount, currency)}
                      </span>
                    </Link>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Cached Historical Exchange Rates (Frankfurter)</CardTitle>
                <Badge tone="sky">{exchange_rates.length} cached</Badge>
              </CardHeader>
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                      <th className="px-4 py-2 font-medium">Pair</th>
                      <th className="px-4 py-2 font-medium">Receipt Date</th>
                      <th className="px-4 py-2 font-medium">Rate Date</th>
                      <th className="px-4 py-2 font-medium text-right">Rate</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {exchange_rates.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-4 text-center text-[var(--text-muted)]"
                        >
                          No historical FX conversions cached yet.
                        </td>
                      </tr>
                    ) : (
                      exchange_rates.slice(0, 15).map((er) => (
                        <tr key={er.id}>
                          <td className="px-4 py-2 font-medium">
                            {er.base_currency} → {er.target_currency}
                          </td>
                          <td className="px-4 py-2 text-[var(--text-secondary)]">
                            {er.requested_date}
                          </td>
                          <td className="px-4 py-2 text-[var(--text-secondary)]">
                            {er.applied_rate_date}
                          </td>
                          <td className="px-4 py-2 text-right font-mono tabular-nums">
                            {er.rate.toFixed(6)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
