"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, FileSpreadsheet, Receipt as ReceiptIcon, UploadCloud } from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import {
  Badge,
  Button,
  Card,
  DuplicateBadge,
  EmptyState,
  Input,
  Select,
  VerificationBadge,
} from "@/components/ui/primitives";
import { EXPENSE_CATEGORIES } from "@/lib/types";
import { formatDateShort, formatMoney } from "@/lib/utils";

export default function ExpensesPage() {
  const { data, searchQuery } = useWorkspace();
  const [category, setCategory] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const [localQ, setLocalQ] = useState("");

  const query = (localQ || searchQuery).trim().toLowerCase();
  const reportingCurrency = data?.settings.reporting_currency || "INR";

  const availableCurrencies = useMemo(() => {
    const set = new Set<string>();
    for (const r of data?.receipts ?? []) {
      if (r.original_currency) set.add(r.original_currency);
    }
    return Array.from(set).sort();
  }, [data]);

  const filtered = useMemo(() => {
    return (data?.receipts ?? []).filter((r) => {
      if (category !== "ALL" && (r.category || "Uncategorized") !== category) {
        return false;
      }
      if (status !== "ALL" && r.verification_status !== status) return false;
      if (
        currencyFilter !== "ALL" &&
        (r.original_currency || "") !== currencyFilter
      ) {
        return false;
      }
      if (query) {
        const hay = `${r.merchant_name || ""} ${r.file_name} ${
          r.category || ""
        } ${r.invoice_number || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [category, currencyFilter, data, query, status]);

  const violationMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of data?.policy_violations ?? []) {
      if (v.status === "open") {
        map.set(v.receipt_id, (map.get(v.receipt_id) ?? 0) + 1);
      }
    }
    return map;
  }, [data]);

  const totalFiltered = filtered.reduce(
    (sum, r) => sum + (r.converted_amount ?? 0),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Expenses Ledger
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Complete multi-currency expense table with historical FX rates, tax breakdown, and policy status.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/api/reports/export?format=csv">
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </Button>
          </a>
          <Link href="/reports">
            <Button variant="primary" size="sm">
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Build PDF Report
            </Button>
          </Link>
        </div>
      </div>

      <Card className="p-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            value={localQ}
            onChange={(e) => setLocalQ(e.target.value)}
            placeholder="Search merchant or invoice..."
          />
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="ALL">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="ALL">All Verification Statuses</option>
            <option value="verified">Verified</option>
            <option value="needs_review">Needs review</option>
            <option value="flagged">Critical issue</option>
            <option value="unverified">Unverified</option>
          </Select>
          <Select
            value={currencyFilter}
            onChange={(e) => setCurrencyFilter(e.target.value)}
          >
            <option value="ALL">All Original Currencies</option>
            {availableCurrencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {data && data.receipts.length === 0 ? (
        <EmptyState
          icon={<ReceiptIcon className="h-5 w-5" />}
          title="No expenses recorded yet"
          description="Upload receipts to populate your multi-currency expense ledger."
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
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <th className="px-4 py-3 font-medium">Merchant / File</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Category</th>
                  <th className="px-4 py-3 font-medium text-right">Original</th>
                  <th className="px-4 py-3 font-medium text-right">Tax</th>
                  <th className="px-4 py-3 font-medium text-right">Hist. FX Rate</th>
                  <th className="px-4 py-3 font-medium text-right">
                    Converted ({reportingCurrency})
                  </th>
                  <th className="px-4 py-3 font-medium">Flags & Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((r) => {
                  const vCount = violationMap.get(r.id) ?? 0;
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/receipts/${r.id}`}
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                        >
                          {r.merchant_name || r.file_name}
                        </Link>
                        {r.invoice_number ? (
                          <div className="text-[10px] text-[var(--text-muted)]">
                            #{r.invoice_number}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)] whitespace-nowrap">
                        {formatDateShort(r.receipt_date)}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-secondary)]">
                        {r.category || "Uncategorized"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {r.original_amount !== null
                          ? formatMoney(
                              r.original_amount,
                              r.original_currency || reportingCurrency
                            )
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                        {r.tax_amount !== null
                          ? formatMoney(
                              r.tax_amount,
                              r.original_currency || reportingCurrency
                            )
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[11px] text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                        {r.exchange_rate !== null
                          ? `${r.exchange_rate.toFixed(4)}${
                              r.applied_rate_date ? ` (${r.applied_rate_date})` : ""
                            }`
                          : r.conversion_status}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-[var(--text-primary)] tabular-nums whitespace-nowrap">
                        {r.converted_amount !== null
                          ? formatMoney(r.converted_amount, reportingCurrency)
                          : "Pending"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <VerificationBadge status={r.verification_status} />
                          <DuplicateBadge
                            status={r.duplicate_status}
                            confidence={r.duplicate_confidence}
                          />
                          {vCount > 0 ? (
                            <Badge tone="rose">Policy Violation</Badge>
                          ) : null}
                          {r.is_demo ? <Badge tone="indigo">Demo</Badge> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-[var(--border-strong)] bg-[var(--bg-elevated)] text-xs font-semibold">
                  <td colSpan={6} className="px-4 py-3 text-[var(--text-secondary)]">
                    Filtered Total ({filtered.length} receipt(s))
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-[var(--text-primary)] tabular-nums">
                    {formatMoney(totalFiltered, reportingCurrency)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
