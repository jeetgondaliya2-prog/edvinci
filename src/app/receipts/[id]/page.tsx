"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileText,
  History,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  ZoomIn,
  ZoomOut,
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
  Input,
  ProcessingBadge,
  Select,
  Skeleton,
  VerificationBadge,
  WarningSeverityBadge,
} from "@/components/ui/primitives";
import {
  EXPENSE_CATEGORIES,
  REPORTING_CURRENCIES,
  type AuditLog,
  type PolicyViolation,
  type Receipt,
} from "@/lib/types";
import { formatDateShort, formatMoney } from "@/lib/utils";

interface EditableLineItem {
  id?: string;
  description: string;
  quantity: string;
  unit_price: string;
  total_price: string;
}

export default function ReceiptDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data, refreshWorkspace, syncPendingFx, notify } = useWorkspace();

  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [violations, setViolations] = useState<PolicyViolation[]>([]);
  const [duplicateOf, setDuplicateOf] = useState<Receipt | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const receiptIdx = (data?.receipts ?? []).findIndex((r) => r.id === params.id);
  const prevReceiptId =
    receiptIdx > 0 ? data?.receipts[receiptIdx - 1]?.id ?? null : null;
  const nextReceiptId =
    receiptIdx >= 0 && receiptIdx < (data?.receipts.length ?? 0) - 1
      ? data?.receipts[receiptIdx + 1]?.id ?? null
      : null;
  const attachedSplit = (data?.expense_splits ?? []).find(
    (s) => s.receipt_id === params.id
  );

  // Preview state
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  // Form fields
  const [merchantName, setMerchantName] = useState("");
  const [merchantAddress, setMerchantAddress] = useState("");
  const [receiptDate, setReceiptDate] = useState("");
  const [receiptTime, setReceiptTime] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [category, setCategory] = useState("Other");
  const [originalAmount, setOriginalAmount] = useState("");
  const [originalCurrency, setOriginalCurrency] = useState("");
  const [subtotal, setSubtotal] = useState("");
  const [taxAmount, setTaxAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<EditableLineItem[]>([]);

  const hydrateForm = useCallback((r: Receipt) => {
    setMerchantName(r.merchant_name || "");
    setMerchantAddress(r.merchant_address || "");
    setReceiptDate(r.receipt_date || "");
    setReceiptTime(r.receipt_time || "");
    setInvoiceNumber(r.invoice_number || "");
    setPaymentMethod(r.payment_method || "");
    setCategory(r.category || "Other");
    setOriginalAmount(r.original_amount !== null ? String(r.original_amount) : "");
    setOriginalCurrency(r.original_currency || "");
    setSubtotal(r.subtotal !== null ? String(r.subtotal) : "");
    setTaxAmount(r.tax_amount !== null ? String(r.tax_amount) : "");
    setNotes(r.notes || "");
    setLineItems(
      r.line_items.map((li) => ({
        id: li.id,
        description: li.description,
        quantity: li.quantity !== null ? String(li.quantity) : "",
        unit_price: li.unit_price !== null ? String(li.unit_price) : "",
        total_price: li.total_price !== null ? String(li.total_price) : "",
      }))
    );
  }, []);

  const loadReceiptDetail = useCallback(
    async (withSpinner = false) => {
      if (withSpinner) setLoading(true);
      try {
        const res = await fetch(`/api/receipts/${params.id}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Receipt not found.");
        setReceipt(json.receipt);
        setAuditLogs(json.auditLogs || []);
        setViolations(json.violations || []);
        setDuplicateOf(json.duplicateOf || null);
        hydrateForm(json.receipt);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Failed to load receipt.",
          "error"
        );
      } finally {
        setLoading(false);
      }
    },
    [hydrateForm, notify, params.id]
  );

  useEffect(() => {
    let active = true;
    fetch(`/api/receipts/${params.id}`, { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Receipt not found.");
        return json;
      })
      .then((json) => {
        if (!active) return;
        setReceipt(json.receipt);
        setAuditLogs(json.auditLogs || []);
        setViolations(json.violations || []);
        setDuplicateOf(json.duplicateOf || null);
        hydrateForm(json.receipt);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        notify(
          err instanceof Error ? err.message : "Failed to load receipt.",
          "error"
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hydrateForm, notify, params.id]);

  const toNullableNumber = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : null;
  };

  const submitPatch = async (extraPatch: Record<string, unknown> = {}) => {
    if (!receipt) return;
    setSaving(true);
    try {
      const payload = {
        merchant_name: merchantName.trim() || null,
        merchant_address: merchantAddress.trim() || null,
        receipt_date: receiptDate.trim() || null,
        receipt_time: receiptTime.trim() || null,
        invoice_number: invoiceNumber.trim() || null,
        payment_method: paymentMethod.trim() || null,
        category: category || null,
        original_amount: toNullableNumber(originalAmount),
        original_currency: originalCurrency.trim().toUpperCase() || null,
        subtotal: toNullableNumber(subtotal),
        tax_amount: toNullableNumber(taxAmount),
        notes: notes.trim() || null,
        line_items: lineItems
          .filter((li) => li.description.trim().length > 0)
          .map((li) => ({
            id: li.id,
            description: li.description.trim(),
            quantity: toNullableNumber(li.quantity),
            unit_price: toNullableNumber(li.unit_price),
            total_price: toNullableNumber(li.total_price),
          })),
        ...extraPatch,
      };

      const res = await fetch(`/api/receipts/${receipt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save changes.");

      setReceipt(json.receipt);
      setAuditLogs(json.auditLogs || []);
      setViolations(json.violations || []);
      hydrateForm(json.receipt);
      await refreshWorkspace();
      if (
        extraPatch.verification_status === "verified" &&
        json.receipt.verification_status !== "verified"
      ) {
        notify(
          "Saved edits, but critical blockers (missing fields or unresolved duplicate) still prevent final verification.",
          "info"
        );
      } else {
        notify("Receipt updated & totals recalculated.", "success");
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleResolveWarning = async (warningId: string) => {
    await submitPatch({
      resolve_warning_ids: [warningId],
      resolution_note: "Reviewed and resolved manually",
    });
  };

  const handleReprocess = async () => {
    if (!receipt) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/receipts/${receipt.id}/reprocess`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Re-extraction failed.");
      await loadReceiptDetail();
      await refreshWorkspace();
      notify("Re-extracted receipt via Groq AI.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Reprocess failed.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!receipt) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/receipts/${receipt.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete receipt.");
      await refreshWorkspace();
      notify("Receipt removed.", "info");
      router.push("/inbox");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Delete failed.", "error");
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-[520px]" />
        <Skeleton className="h-[520px]" />
      </div>
    );
  }

  if (!receipt) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-semibold">Receipt not found</p>
        <Link href="/inbox" className="mt-3 inline-block">
          <Button variant="primary" size="sm">
            Back to Receipt Inbox
          </Button>
        </Link>
      </Card>
    );
  }

  const isPdf = receipt.file_mime_type === "application/pdf";
  const isManual = receipt.file_path === "manual:none";
  const fileSrc = `/api/receipts/${receipt.id}/file`;
  const unresolvedWarnings = receipt.warnings.filter((w) => !w.resolved);

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <Link href="/inbox">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" />
              Inbox
            </Button>
          </Link>
          {prevReceiptId || nextReceiptId ? (
            <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              <button
                disabled={!prevReceiptId}
                onClick={() => prevReceiptId && router.push(`/receipts/${prevReceiptId}`)}
                className="p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                aria-label="Previous receipt"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                disabled={!nextReceiptId}
                onClick={() => nextReceiptId && router.push(`/receipts/${nextReceiptId}`)}
                className="border-l border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                aria-label="Next receipt"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-semibold text-[var(--text-primary)]">
                {receipt.merchant_name || receipt.file_name}
              </h1>
              <VerificationBadge status={receipt.verification_status} />
              <ProcessingBadge status={receipt.processing_status} />
              <DuplicateBadge
                status={receipt.duplicate_status}
                confidence={receipt.duplicate_confidence}
              />
              {receipt.is_demo ? <Badge tone="indigo">Demo Fixture</Badge> : null}
              {attachedSplit ? (
                <Link href="/team">
                  <Badge tone="sky">
                    <Users className="h-3 w-3" />
                    Split ({attachedSplit.shares.length})
                  </Badge>
                </Link>
              ) : null}
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              ID: {receipt.id} · File: {receipt.file_name} · Quality:{" "}
              {receipt.image_quality} · Language: {receipt.detected_language || "Auto"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isManual ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={handleReprocess}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-run Groq AI
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={() => submitPatch()}
          >
            <Save className="h-3.5 w-3.5" />
            Save Edits
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={saving}
            onClick={() =>
              submitPatch({
                verification_status: "verified",
                resolve_review_warnings: true,
              })
            }
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Save & Verify
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={saving}
            onClick={handleDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Main Split View: Left = Original Document, Right = Verification Form */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Document Preview (5 cols) */}
        <div className="space-y-4 lg:col-span-5">
          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle>
                {isManual ? "Manual Expense Voucher" : "Original Receipt Preview"}
              </CardTitle>
              {!isManual ? (
                <div className="flex items-center gap-1">
                  {!isPdf ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setZoom((z) => Math.max(0.5, z - 0.2))}
                        aria-label="Zoom out"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setZoom((z) => Math.min(2.4, z + 0.2))}
                        aria-label="Zoom in"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setRotation((r) => (r + 90) % 360)}
                        aria-label="Rotate"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : null}
                  <a
                    href={fileSrc}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-medium text-[var(--accent-text)] hover:underline px-2"
                  >
                    Open Raw
                  </a>
                </div>
              ) : null}
            </CardHeader>
            {isManual ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center bg-[var(--bg-elevated)] p-6 text-center">
                <FileText className="mb-2.5 h-8 w-8 text-[var(--text-muted)]" />
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  Manual Expense Entry
                </div>
                <p className="mt-1 max-w-xs text-[11px] text-[var(--text-secondary)]">
                  Recorded directly in the Expenses Ledger without an uploaded image or PDF scan. You can edit amounts, historical FX, or line items on the right.
                </p>
              </div>
            ) : (
              <div className="flex min-h-[420px] max-h-[680px] items-center justify-center overflow-auto bg-black/40 p-4">
                {isPdf ? (
                  <iframe
                    src={fileSrc}
                    title={receipt.file_name}
                    className="h-[600px] w-full rounded-lg border border-[var(--border-subtle)] bg-white"
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fileSrc}
                    alt={receipt.file_name}
                    style={{
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transformOrigin: "center center",
                    }}
                    className="max-w-full rounded-lg shadow-md transition-transform duration-150"
                  />
                )}
              </div>
            )}
          </Card>

          {/* Transparent Confidence Breakdown */}
          <Card>
            <CardHeader>
              <CardTitle>Transparent Extraction Confidence</CardTitle>
              <Badge
                tone={
                  receipt.extraction_confidence.overall >= 80
                    ? "emerald"
                    : receipt.extraction_confidence.overall >= 55
                    ? "amber"
                    : "rose"
                }
              >
                Overall: {receipt.extraction_confidence.overall}%
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                {receipt.extraction_confidence.methodology}
              </p>
              <div className="space-y-2.5">
                {Object.entries(receipt.extraction_confidence.field_details).map(
                  ([field, detail]) => (
                    <div
                      key={field}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium capitalize text-[var(--text-primary)]">
                          {field.replace(/_/g, " ")}
                        </span>
                        <span
                          className={`font-mono font-semibold tabular-nums ${
                            detail.tier === "high"
                              ? "text-emerald-400"
                              : detail.tier === "medium"
                              ? "text-amber-400"
                              : "text-rose-400"
                          }`}
                        >
                          {detail.score}%
                        </span>
                      </div>
                      <ul className="mt-1 space-y-0.5 text-[11px] text-[var(--text-secondary)]">
                        {detail.reasons.map((r, i) => (
                          <li key={i}>• {r}</li>
                        ))}
                      </ul>
                    </div>
                  )
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Verification & Editing Panel (7 cols) */}
        <div className="space-y-4 lg:col-span-7">
          {/* Warnings & Duplicate Resolution */}
          {receipt.warnings.length > 0 || duplicateOf || violations.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  Validation Warnings & Alerts ({unresolvedWarnings.length} open)
                </CardTitle>
                {duplicateOf ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={saving}
                    onClick={() =>
                      submitPatch({ duplicate_status: "resolved_not_duplicate" })
                    }
                  >
                    Mark Not a Duplicate
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-2.5">
                {duplicateOf ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs">
                    <div className="flex items-center gap-2">
                      <Copy className="h-4 w-4 text-rose-400 shrink-0" />
                      <div>
                        <div className="font-semibold text-rose-300">
                          Matched Original: {duplicateOf.merchant_name || duplicateOf.file_name}
                        </div>
                        <div className="text-[11px] text-rose-200/80">
                          {formatDateShort(duplicateOf.receipt_date)} ·{" "}
                          {duplicateOf.original_amount !== null
                            ? formatMoney(
                                duplicateOf.original_amount,
                                duplicateOf.original_currency || "USD"
                              )
                            : "Missing"}
                        </div>
                      </div>
                    </div>
                    <Link href={`/receipts/${duplicateOf.id}`}>
                      <Button variant="secondary" size="sm">
                        View Original
                      </Button>
                    </Link>
                  </div>
                ) : null}

                {violations.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-orange-300">
                        Policy Violation: {v.policy_name}
                      </div>
                      <div className="text-[11px] text-orange-200/80">{v.reason}</div>
                    </div>
                    <Badge tone={v.status === "open" ? "rose" : "neutral"}>
                      {v.status}
                    </Badge>
                  </div>
                ))}

                {receipt.warnings.map((w) => (
                  <div
                    key={w.id}
                    className={`flex items-start justify-between gap-3 rounded-lg border p-3 text-xs ${
                      w.resolved
                        ? "border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-60"
                        : w.severity === "critical"
                        ? "border-rose-500/30 bg-rose-500/10"
                        : w.severity === "needs_review"
                        ? "border-orange-500/30 bg-orange-500/10"
                        : "border-amber-500/30 bg-amber-500/10"
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {w.resolved ? (
                          <Badge tone="emerald">Resolved</Badge>
                        ) : (
                          <WarningSeverityBadge severity={w.severity} />
                        )}
                        <span className="font-semibold text-[var(--text-primary)]">
                          {w.message}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {w.detail}
                      </p>
                    </div>
                    {!w.resolved ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={saving}
                        onClick={() => handleResolveWarning(w.id)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Resolve
                      </Button>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          {/* Historical Currency Conversion Card */}
          <Card>
            <CardHeader>
              <CardTitle>Historical Currency Conversion (Frankfurter API)</CardTitle>
              <Button variant="ghost" size="sm" onClick={syncPendingFx}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh FX
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">Original</div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                  {receipt.original_amount !== null
                    ? formatMoney(
                        receipt.original_amount,
                        receipt.original_currency || receipt.reporting_currency
                      )
                    : "Missing"}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="text-[11px] text-[var(--text-muted)]">
                  Applied Historical Rate
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums">
                  {receipt.exchange_rate !== null
                    ? `1 ${receipt.original_currency} = ${receipt.exchange_rate.toFixed(
                        6
                      )} ${receipt.reporting_currency}`
                    : receipt.conversion_status.toUpperCase()}
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                  {receipt.applied_rate_date
                    ? `Rate date: ${receipt.applied_rate_date}`
                    : receipt.exchange_rate_source || "Provide date & currency"}
                </div>
              </div>
              <div className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3">
                <div className="text-[11px] text-[var(--accent-text)]">
                  Converted ({receipt.reporting_currency})
                </div>
                <div className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)] tabular-nums">
                  {receipt.converted_amount !== null
                    ? formatMoney(receipt.converted_amount, receipt.reporting_currency)
                    : "Pending"}
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--text-secondary)]">
                  {receipt.exchange_rate_source || "Historical rate"}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Editable Receipt Form */}
          <Card>
            <CardHeader>
              <CardTitle>Extracted Receipt Fields (Human-in-the-Loop Editor)</CardTitle>
              <span className="text-[11px] text-[var(--text-muted)]">
                Changes recalculate FX, analytics & reports
              </span>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Merchant Name
                  </label>
                  <Input
                    value={merchantName}
                    onChange={(e) => setMerchantName(e.target.value)}
                    placeholder="Enter merchant name"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Category
                  </label>
                  <Select
                    className="w-full"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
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
                    Receipt Date (YYYY-MM-DD)
                  </label>
                  <Input
                    type="date"
                    value={receiptDate}
                    onChange={(e) => setReceiptDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Receipt Time
                  </label>
                  <Input
                    value={receiptTime}
                    onChange={(e) => setReceiptTime(e.target.value)}
                    placeholder="HH:MM"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Original Total Amount
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={originalAmount}
                    onChange={(e) => setOriginalAmount(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Original Currency (3-letter ISO)
                  </label>
                  <Input
                    value={originalCurrency}
                    maxLength={3}
                    onChange={(e) =>
                      setOriginalCurrency(e.target.value.toUpperCase())
                    }
                    list="currency-suggestions"
                    placeholder="INR, USD, EUR..."
                  />
                  <datalist id="currency-suggestions">
                    {REPORTING_CURRENCIES.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Subtotal
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={subtotal}
                    onChange={(e) => setSubtotal(e.target.value)}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Tax Amount
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={taxAmount}
                    onChange={(e) => setTaxAmount(e.target.value)}
                    placeholder="Optional"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Invoice Number
                  </label>
                  <Input
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="Invoice / receipt #"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Payment Method
                  </label>
                  <Input
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    placeholder="Visa, Corporate Card, Cash..."
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Merchant Address
                </label>
                <Input
                  value={merchantAddress}
                  onChange={(e) => setMerchantAddress(e.target.value)}
                  placeholder="Street, city, country"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Reviewer Notes
                </label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional justification or audit context..."
                />
              </div>

              {/* Line Items Editor */}
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Line Items ({lineItems.length})
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setLineItems((prev) => [
                        ...prev,
                        {
                          description: "",
                          quantity: "1",
                          unit_price: "",
                          total_price: "",
                        },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Item
                  </Button>
                </div>

                {lineItems.length === 0 ? (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    No line items extracted. Click Add Item to record itemized breakdown.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {lineItems.map((li, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 items-center gap-2"
                      >
                        <Input
                          className="col-span-5"
                          placeholder="Item description"
                          value={li.description}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, description: e.target.value } : row
                              )
                            )
                          }
                        />
                        <Input
                          className="col-span-2"
                          type="number"
                          step="0.01"
                          placeholder="Qty"
                          value={li.quantity}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, quantity: e.target.value } : row
                              )
                            )
                          }
                        />
                        <Input
                          className="col-span-2"
                          type="number"
                          step="0.01"
                          placeholder="Unit"
                          value={li.unit_price}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, unit_price: e.target.value } : row
                              )
                            )
                          }
                        />
                        <Input
                          className="col-span-2"
                          type="number"
                          step="0.01"
                          placeholder="Total"
                          value={li.total_price}
                          onChange={(e) =>
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, total_price: e.target.value } : row
                              )
                            )
                          }
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setLineItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="col-span-1 flex justify-center text-[var(--text-muted)] hover:text-rose-400"
                          aria-label="Remove line item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Audit History */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[var(--text-secondary)]" />
                <CardTitle>Audit Trail ({auditLogs.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 max-h-60 overflow-y-auto">
              {auditLogs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No manual edits logged yet.
                </p>
              ) : (
                auditLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-medium text-[var(--text-primary)]">
                        {log.actor}
                      </span>{" "}
                      <span className="text-[var(--text-secondary)]">
                        {log.field_name
                          ? `updated ${log.field_name}: ${log.old_value} → ${log.new_value}`
                          : `${log.action}${log.new_value ? ` (${log.new_value})` : ""}`}
                      </span>
                      {log.reason ? (
                        <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">
                          {log.reason}
                        </div>
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[10px] text-[var(--text-muted)]">
                      {log.created_at.slice(0, 16).replace("T", " ")}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
