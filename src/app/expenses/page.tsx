"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import Decimal from "decimal.js";
import {
  Download,
  FileSpreadsheet,
  Plus,
  Receipt as ReceiptIcon,
  UploadCloud,
  X,
} from "lucide-react";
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
import { EXPENSE_CATEGORIES, REPORTING_CURRENCIES } from "@/lib/types";
import { formatDateShort, formatMoney, roundMoney } from "@/lib/utils";

export default function ExpensesPage() {
  const { data, refreshWorkspace, notify } = useWorkspace();
  const { searchQuery } = useWorkspace();
  const [category, setCategory] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [currencyFilter, setCurrencyFilter] = useState("ALL");
  const [localQ, setLocalQ] = useState("");

  // Manual expense modal state
  const [showManualModal, setShowManualModal] = useState(false);
  const [mMerchant, setMMerchant] = useState("");
  const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mAmount, setMAmount] = useState("");
  const [mCurrency, setMCurrency] = useState("INR");
  const [mCategory, setMCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [mTax, setMTax] = useState("");
  const [mPayment, setMPayment] = useState("");
  const [mNotes, setMNotes] = useState("");
  const [creating, setCreating] = useState(false);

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

  const totalFiltered = useMemo(() => {
    const dec = filtered.reduce((sum, r) => {
      const val =
        r.converted_amount ??
        (r.original_amount !== null && r.original_currency === reportingCurrency
          ? r.original_amount
          : 0);
      return sum.plus(val);
    }, new Decimal(0));
    return roundMoney(dec.toNumber(), reportingCurrency);
  }, [filtered, reportingCurrency]);

  const exportFilterQuery = useMemo(() => {
    const sp = new URLSearchParams();
    if (category !== "ALL") sp.set("category", category);
    if (status !== "ALL") sp.set("verificationStatus", status);
    if (currencyFilter !== "ALL") sp.set("currency", currencyFilter);
    if (query) sp.set("merchant", query);
    return sp.toString();
  }, [category, currencyFilter, query, status]);

  const createManualExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          merchant_name: mMerchant.trim(),
          receipt_date: mDate,
          original_amount: Number(mAmount),
          original_currency: mCurrency,
          category: mCategory,
          tax_amount: mTax.trim() ? Number(mTax) : null,
          payment_method: mPayment.trim() || null,
          notes: mNotes.trim() || null,
          verify_immediately: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add expense.");
      setShowManualModal(false);
      setMMerchant("");
      setMAmount("");
      setMTax("");
      setMPayment("");
      setMNotes("");
      await refreshWorkspace();
      notify("Manual expense recorded with historical FX conversion.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save expense.", "error");
    } finally {
      setCreating(false);
    }
  };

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
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setMCurrency(reportingCurrency);
              setShowManualModal(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Manual Expense
          </Button>
          <a
            href={`/api/reports/export?format=csv${
              exportFilterQuery ? `&${exportFilterQuery}` : ""
            }`}
          >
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

      {/* Filters */}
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
          description="Upload scanned receipts or enter a cash/manual expense directly to populate your multi-currency ledger."
          actions={
            <>
              <Link href="/upload">
                <Button variant="primary">
                  <UploadCloud className="h-3.5 w-3.5" />
                  Upload Receipts
                </Button>
              </Link>
              <Button
                variant="secondary"
                onClick={() => {
                  setMCurrency(reportingCurrency);
                  setShowManualModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Manual Expense
              </Button>
            </>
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

      {/* Manual Expense Modal */}
      {showManualModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4 backdrop-blur-xs"
          onClick={() => setShowManualModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h2 className="text-sm font-semibold">Add Manual Expense</h2>
              <button
                onClick={() => setShowManualModal(false)}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={createManualExpense} className="space-y-3.5 p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Merchant Name *
                  </label>
                  <Input
                    value={mMerchant}
                    onChange={(e) => setMMerchant(e.target.value)}
                    placeholder="e.g. Uber Airport Transfer"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Date *
                  </label>
                  <Input
                    type="date"
                    value={mDate}
                    onChange={(e) => setMDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Amount *
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={mAmount}
                    onChange={(e) => setMAmount(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Currency *
                  </label>
                  <Select
                    className="w-full"
                    value={mCurrency}
                    onChange={(e) => setMCurrency(e.target.value)}
                  >
                    {REPORTING_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Category
                  </label>
                  <Select
                    className="w-full"
                    value={mCategory}
                    onChange={(e) => setMCategory(e.target.value)}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Tax Amount (Optional)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={mTax}
                    onChange={(e) => setMTax(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Payment Method (Optional)
                </label>
                <Input
                  value={mPayment}
                  onChange={(e) => setMPayment(e.target.value)}
                  placeholder="Cash, Corporate Card, UPI..."
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Notes
                </label>
                <Input
                  value={mNotes}
                  onChange={(e) => setMNotes(e.target.value)}
                  placeholder="Business justification..."
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setShowManualModal(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={creating}>
                  {creating ? "Saving..." : "Save Expense"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
