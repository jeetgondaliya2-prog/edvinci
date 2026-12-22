"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckSquare,
  Copy,
  Eye,
  FlaskConical,
  Inbox as InboxIcon,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import {
  Badge,
  Button,
  Card,
  DuplicateBadge,
  EmptyState,
  Input,
  ProcessingBadge,
  Select,
  VerificationBadge,
  WarningSeverityBadge,
} from "@/components/ui/primitives";
import { EXPENSE_CATEGORIES } from "@/lib/types";
import { formatDateShort, formatMoney } from "@/lib/utils";

type FilterTab =
  | "all"
  | "pending"
  | "critical"
  | "duplicates"
  | "verified"
  | "failed";

const VALID_TABS = new Set<FilterTab>([
  "all",
  "pending",
  "critical",
  "duplicates",
  "verified",
  "failed",
]);

export default function ReceiptInboxPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlFilter = searchParams.get("filter") as FilterTab | null;
  const tab: FilterTab = urlFilter && VALID_TABS.has(urlFilter) ? urlFilter : "all";
  const urlQuery = searchParams.get("q") || "";

  const { data, searchQuery, refreshWorkspace, runDemoAction, mutating, notify } =
    useWorkspace();
  const [localSearchOverride, setLocalSearchOverride] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const localSearch = localSearchOverride ?? urlQuery;
  const combinedQuery = (localSearch || searchQuery).trim().toLowerCase();

  const setTab = (nextTab: FilterTab) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (nextTab === "all") sp.delete("filter");
    else sp.set("filter", nextTab);
    const qs = sp.toString();
    router.replace(qs ? `/inbox?${qs}` : "/inbox");
  };

  const receipts = useMemo(() => {
    if (!data) return [];
    return data.receipts.filter((r) => {
      if (tab === "pending" && r.verification_status === "verified") return false;
      if (tab === "verified" && r.verification_status !== "verified") return false;
      if (tab === "failed" && r.processing_status !== "failed") return false;
      if (
        tab === "critical" &&
        !r.warnings.some((w) => !w.resolved && w.severity === "critical")
      ) {
        return false;
      }
      if (
        tab === "duplicates" &&
        r.duplicate_status !== "exact_duplicate" &&
        r.duplicate_status !== "likely_duplicate"
      ) {
        return false;
      }
      if (
        categoryFilter !== "ALL" &&
        (r.category || "Uncategorized") !== categoryFilter
      ) {
        return false;
      }
      if (combinedQuery) {
        const hay = [
          r.merchant_name,
          r.file_name,
          r.category,
          r.invoice_number,
          r.original_currency,
          ...r.line_items.map((l) => l.description),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(combinedQuery)) return false;
      }
      return true;
    });
  }, [categoryFilter, combinedQuery, data, tab]);

  const visibleIdSet = useMemo(() => new Set(receipts.map((r) => r.id)), [receipts]);
  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => visibleIdSet.has(id)),
    [selectedIds, visibleIdSet]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (activeSelectedIds.length === receipts.length && receipts.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(receipts.map((r) => r.id));
    }
  };

  const runBulk = async (action: "verify" | "delete") => {
    if (activeSelectedIds.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/receipts/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, receiptIds: activeSelectedIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Bulk action failed.");
      setSelectedIds([]);
      await refreshWorkspace();
      if (action === "verify") {
        notify(
          `Verified ${json.affected} receipt(s)${
            json.skipped > 0 ? ` (${json.skipped} skipped due to critical blockers)` : ""
          }.`,
          "success"
        );
      } else {
        notify(`Deleted ${json.affected} receipt(s).`, "info");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Bulk action failed.", "error");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/receipts/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json();
        throw new Error(json.error || "Delete failed.");
      }
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await refreshWorkspace();
      notify("Receipt deleted.", "info");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleReprocess = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/receipts/${id}/reprocess`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Reprocess failed.");
      await refreshWorkspace();
      notify("Receipt re-extracted via Groq AI.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reprocess failed.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    const all = data?.receipts ?? [];
    return {
      all: all.length,
      pending: all.filter((r) => r.verification_status !== "verified").length,
      critical: all.filter((r) =>
        r.warnings.some((w) => !w.resolved && w.severity === "critical")
      ).length,
      duplicates: all.filter(
        (r) =>
          r.duplicate_status === "exact_duplicate" ||
          r.duplicate_status === "likely_duplicate"
      ).length,
      verified: all.filter((r) => r.verification_status === "verified").length,
      failed: all.filter((r) => r.processing_status === "failed").length,
    };
  }, [data]);

  const reportingCurrency = data?.settings.reporting_currency || "INR";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Receipt Inbox & Triage
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Inspect extracted receipts, resolve validation warnings, review potential duplicates, and approve verified expenses.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/upload">
            <Button variant="primary" size="sm">
              <UploadCloud className="h-3.5 w-3.5" />
              Upload Receipts
            </Button>
          </Link>
        </div>
      </div>

      {/* Filter Tabs + Controls */}
      <Card className="p-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", `All (${counts.all})`],
                ["pending", `Needs Review (${counts.pending})`],
                ["critical", `Critical (${counts.critical})`],
                ["duplicates", `Duplicates (${counts.duplicates})`],
                ["verified", `Verified (${counts.verified})`],
                ["failed", `Failed (${counts.failed})`],
              ] as Array<[FilterTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  tab === key
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={localSearch}
              onChange={(e) => setLocalSearchOverride(e.target.value)}
              placeholder="Filter merchant, item, invoice..."
              className="w-52"
            />
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {/* Bulk Action Toolbar */}
      {receipts.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs">
          <label className="flex items-center gap-2 cursor-pointer text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={
                receipts.length > 0 &&
                activeSelectedIds.length === receipts.length
              }
              onChange={toggleSelectAll}
            />
            <span>
              {activeSelectedIds.length > 0
                ? `${activeSelectedIds.length} of ${receipts.length} selected`
                : `Select all (${receipts.length})`}
            </span>
          </label>

          {activeSelectedIds.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={bulkBusy}
                onClick={() => runBulk("verify")}
              >
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                Bulk Verify ({activeSelectedIds.length})
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={bulkBusy}
                onClick={() => runBulk("delete")}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected
              </Button>
            </div>
          ) : (
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <CheckSquare className="h-3.5 w-3.5" />
              Select rows for batch verification or cleanup
            </span>
          )}
        </div>
      ) : null}

      {/* Empty State */}
      {data && data.receipts.length === 0 ? (
        <EmptyState
          icon={<InboxIcon className="h-5 w-5" />}
          title="Your Receipt Inbox is empty"
          description="Upload receipt images/PDFs or load the 7 labeled demonstration receipts to inspect AI extraction, blurry-document flagging, and duplicate detection."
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
                disabled={mutating}
                onClick={() => runDemoAction("load")}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                Load Demo Dataset
              </Button>
            </>
          }
        />
      ) : receipts.length === 0 ? (
        <Card className="p-8 text-center text-xs text-[var(--text-muted)]">
          No receipts match the current filter criteria.
        </Card>
      ) : (
        <div className="space-y-3">
          {receipts.map((r) => {
            const unresolved = r.warnings.filter((w) => !w.resolved);
            const isChecked = activeSelectedIds.includes(r.id);
            return (
              <Card
                key={r.id}
                className={`p-4 transition-colors ${
                  isChecked
                    ? "border-[var(--accent)] bg-[var(--accent-soft)]/30"
                    : "hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelect(r.id)}
                      className="mt-1 shrink-0 cursor-pointer"
                      aria-label={`Select ${r.merchant_name || r.file_name}`}
                    />
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/receipts/${r.id}`}
                          className="text-sm font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                        >
                          {r.merchant_name || r.file_name}
                        </Link>
                        <VerificationBadge status={r.verification_status} />
                        <ProcessingBadge status={r.processing_status} />
                        <DuplicateBadge
                          status={r.duplicate_status}
                          confidence={r.duplicate_confidence}
                        />
                        {r.is_demo ? <Badge tone="indigo">Demo</Badge> : null}
                        {r.detected_language && r.detected_language !== "English" ? (
                          <Badge tone="sky">{r.detected_language}</Badge>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                        <span>Date: {formatDateShort(r.receipt_date)}</span>
                        <span>Category: {r.category || "Uncategorized"}</span>
                        <span>
                          Original:{" "}
                          <strong className="font-mono text-[var(--text-primary)] tabular-nums">
                            {r.original_amount !== null
                              ? formatMoney(
                                  r.original_amount,
                                  r.original_currency || reportingCurrency
                                )
                              : "Missing"}
                          </strong>
                        </span>
                        <span>
                          Converted:{" "}
                          <strong className="font-mono text-[var(--accent-text)] tabular-nums">
                            {r.converted_amount !== null
                              ? formatMoney(r.converted_amount, reportingCurrency)
                              : r.conversion_status === "pending"
                              ? "Pending FX"
                              : "—"}
                          </strong>
                        </span>
                        <span>
                          Confidence:{" "}
                          <strong className="tabular-nums">
                            {r.extraction_confidence.overall}%
                          </strong>
                        </span>
                      </div>

                      {unresolved.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {unresolved.slice(0, 3).map((w) => (
                            <span
                              key={w.id}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px]"
                            >
                              <WarningSeverityBadge severity={w.severity} />
                              <span className="text-[var(--text-secondary)]">
                                {w.message}
                              </span>
                            </span>
                          ))}
                          {unresolved.length > 3 ? (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              +{unresolved.length - 3} more
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {r.duplicate_of_receipt_id ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-orange-600 dark:text-orange-400">
                          <Copy className="h-3 w-3" />
                          <span>Matches original receipt:</span>
                          <Link
                            href={`/receipts/${r.duplicate_of_receipt_id}`}
                            className="underline hover:opacity-80"
                          >
                            Inspect original ({r.duplicate_of_receipt_id.slice(0, 8)})
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {r.processing_status === "failed" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === r.id}
                        onClick={() => handleReprocess(r.id)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry AI
                      </Button>
                    ) : null}
                    <Link href={`/receipts/${r.id}`}>
                      <Button variant="primary" size="sm">
                        <Eye className="h-3.5 w-3.5" />
                        Review & Edit
                      </Button>
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyId === r.id}
                      onClick={() => handleDelete(r.id)}
                      aria-label={`Delete ${r.file_name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {counts.critical > 0 ? (
        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
          <AlertTriangle className="h-3.5 w-3.5 text-rose-500" />
          <span>
            Critical and unverified receipts are never silently omitted from CSV or PDF exports — they appear clearly labeled until verified.
          </span>
        </div>
      ) : null}
    </div>
  );
}
