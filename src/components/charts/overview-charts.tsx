"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "@/lib/utils";

const PALETTE = [
  "#2563EB",
  "#0EA5E9",
  "#10B981",
  "#D97706",
  "#0D9488",
  "#64748B",
  "#3B82F6",
  "#475569",
];

function ChartTooltip({
  active,
  payload,
  label,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number; color?: string }>;
  label?: string;
  currency: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-lg">
      {label ? (
        <div className="mb-1 font-medium text-[var(--text-primary)]">
          {label}
        </div>
      ) : null}
      {payload.map((entry, idx) => (
        <div
          key={idx}
          className="flex items-center justify-between gap-4 text-[var(--text-secondary)]"
        >
          <span className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: entry.color || "#6366F1" }}
            />
            {entry.name}
          </span>
          <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
            {formatMoney(Number(entry.value ?? 0), currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MonthlyTrendChart({
  data,
  currency,
}: {
  data: Array<{ label: string; amount: number; tax: number }>;
  currency: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-xs text-[var(--text-muted)]">
        No dated receipts recorded yet.
      </div>
    );
  }
  return (
    <div className="h-60 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
              <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
            width={60}
            tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
          />
          <Tooltip content={<ChartTooltip currency={currency} />} />
          <Area
            type="monotone"
            dataKey="amount"
            name="Spending"
            stroke="#2563EB"
            strokeWidth={2}
            fill="url(#spendFill)"
          />
          <Area
            type="monotone"
            dataKey="tax"
            name="Tax"
            stroke="#10B981"
            strokeWidth={1.5}
            fill="transparent"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CategoryBreakdownChart({
  data,
  currency,
}: {
  data: Array<{ category: string; amount: number; sharePct: number }>;
  currency: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-xs text-[var(--text-muted)]">
        No categorized expenses yet.
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="amount"
              nameKey="category"
              innerRadius={48}
              outerRadius={78}
              paddingAngle={2}
            >
              {data.map((_, idx) => (
                <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip currency={currency} />} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="space-y-2">
        {data.slice(0, 6).map((item, idx) => (
          <div
            key={item.category}
            className="flex items-center justify-between gap-2 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
              />
              <span className="truncate text-[var(--text-secondary)]">
                {item.category}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              <span className="font-medium text-[var(--text-primary)]">
                {formatMoney(item.amount, currency)}
              </span>
              <span className="w-10 text-right text-[11px] text-[var(--text-muted)]">
                {item.sharePct}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WeeklySpendChart({
  data,
  currency,
}: {
  data: Array<{ label: string; amount: number }>;
  currency: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-xs text-[var(--text-muted)]">
        No weekly activity yet.
      </div>
    );
  }
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
            width={54}
            tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
          />
          <Tooltip content={<ChartTooltip currency={currency} />} />
          <Bar dataKey="amount" name="Weekly Spend" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthComparisonChart({
  data,
  currency,
}: {
  data: Array<{ category: string; currentMonth: number; previousMonth: number }>;
  currency: string;
}) {
  if (data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center text-xs text-[var(--text-muted)]">
        Need receipts across categories for comparison.
      </div>
    );
  }
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
          <XAxis
            dataKey="category"
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
            tickFormatter={(v) => String(v).split(" ")[0]}
          />
          <YAxis
            tick={{ fontSize: 10, fill: "#94a3b8" }}
            axisLine={false}
            tickLine={false}
            width={54}
            tickFormatter={(v) => formatMoney(Number(v), currency, { compact: true })}
          />
          <Tooltip content={<ChartTooltip currency={currency} />} />
          <Bar dataKey="previousMonth" name="Prior Month" fill="#475569" radius={[4, 4, 0, 0]} />
          <Bar dataKey="currentMonth" name="Latest Month" fill="#2563EB" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
