"use client";

import React, { useCallback, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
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
  ProcessingBadge,
} from "@/components/ui/primitives";
import type { ProcessingStatus, Receipt } from "@/lib/types";
import { formatMoney } from "@/lib/utils";

interface QueuedFile {
  localId: string;
  file: File;
  previewUrl: string | null;
  isPdf: boolean;
  validationError: string | null;
  status: "queued" | "uploading" | ProcessingStatus;
  progress: number;
  error: string | null;
  receipt?: Receipt;
}

const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_EXT = new Set(["jpg", "jpeg", "png", "pdf"]);

function validateClientFile(file: File): string | null {
  const ext = file.name.toLowerCase().split(".").pop() || "";
  if (!ALLOWED_EXT.has(ext)) {
    return `Unsupported file type ".${ext}". Use JPG, JPEG, PNG, or PDF.`;
  }
  if (file.size === 0) {
    return "File is empty (0 bytes).";
  }
  if (file.size > MAX_BYTES) {
    return "File exceeds 15 MB limit.";
  }
  return null;
}

export default function UploadReceiptsPage() {
  const { data, refreshWorkspace, notify } = useWorkspace();
  const [queue, setQueue] = useState<QueuedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const enqueueFiles = useCallback((files: FileList | File[]) => {
    const list = Array.from(files);
    const items: QueuedFile[] = list.map((file) => {
      const ext = file.name.toLowerCase().split(".").pop() || "";
      const isPdf = file.type === "application/pdf" || ext === "pdf";
      const validationError = validateClientFile(file);
      const previewUrl =
        !isPdf && !validationError ? URL.createObjectURL(file) : null;
      return {
        localId: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        file,
        previewUrl,
        isPdf,
        validationError,
        status: validationError ? "failed" : "queued",
        progress: 0,
        error: validationError,
      };
    });
    setQueue((prev) => [...prev, ...items]);
  }, []);

  const removeItem = (localId: string) => {
    setQueue((prev) => {
      const item = prev.find((q) => q.localId === localId);
      if (item?.previewUrl) URL.revokeObjectURL(item.previewUrl);
      return prev.filter((q) => q.localId !== localId);
    });
  };

  const uploadSingleItem = async (item: QueuedFile) => {
    if (item.validationError) return;

    setQueue((prev) =>
      prev.map((q) =>
        q.localId === item.localId
          ? { ...q, status: "uploading", progress: 25, error: null }
          : q
      )
    );

    try {
      const formData = new FormData();
      formData.append("files", item.file);

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: "processing", progress: 60 }
            : q
        )
      );

      const res = await fetch("/api/receipts/upload", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Upload failed.");
      }

      const fileResult = json.results?.[0];
      if (!fileResult) {
        throw new Error("Server returned no file processing result.");
      }

      const receipt: Receipt | undefined = fileResult.receipt;
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: receipt?.processing_status || (fileResult.ok ? "extracted" : "failed"),
                progress: 100,
                receipt,
                error: fileResult.error || null,
              }
            : q
        )
      );
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? {
                ...q,
                status: "failed",
                progress: 100,
                error: err instanceof Error ? err.message : "Upload failed.",
              }
            : q
        )
      );
    }
  };

  const processBatch = async (onlyFailed = false) => {
    const targets = queue.filter((q) =>
      onlyFailed
        ? q.status === "failed" && !q.validationError
        : q.status === "queued" && !q.validationError
    );
    if (targets.length === 0) return;

    setBatchRunning(true);
    for (const item of targets) {
      await uploadSingleItem(item);
    }
    await refreshWorkspace();
    setBatchRunning(false);
    notify(`Finished processing ${targets.length} receipt(s).`, "success");
  };

  const retryReceiptExtraction = async (item: QueuedFile) => {
    if (item.receipt?.id) {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: "processing", progress: 50, error: null }
            : q
        )
      );
      try {
        const res = await fetch(`/api/receipts/${item.receipt.id}/reprocess`, {
          method: "POST",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Reprocess failed.");
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: json.receipt.processing_status,
                  progress: 100,
                  receipt: json.receipt,
                  error: null,
                }
              : q
          )
        );
        await refreshWorkspace();
        notify(`Re-extracted ${item.file.name}.`, "success");
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === item.localId
              ? {
                  ...q,
                  status: "failed",
                  progress: 100,
                  error: err instanceof Error ? err.message : "Retry failed.",
                }
              : q
          )
        );
      }
      return;
    }
    await uploadSingleItem(item);
    await refreshWorkspace();
  };

  const pendingUploadCount = queue.filter(
    (q) => q.status === "queued" && !q.validationError
  ).length;
  const failedRetryCount = queue.filter(
    (q) => q.status === "failed" && !q.validationError
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            Smart Receipt Upload
          </h1>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Batch upload JPG, JPEG, PNG, or PDF receipts. Each document runs through Groq multimodal extraction, historical Frankfurter FX conversion, and duplicate/error checks independently.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {failedRetryCount > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={batchRunning}
              onClick={() => processBatch(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Failed ({failedRetryCount})
            </Button>
          ) : null}
          <Button
            variant="primary"
            size="sm"
            disabled={batchRunning || pendingUploadCount === 0}
            onClick={() => processBatch(false)}
          >
            {batchRunning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
            {batchRunning
              ? "Processing Batch..."
              : `Process Queue (${pendingUploadCount})`}
          </Button>
        </div>
      </div>

      {/* Missing API Key Honest Banner */}
      {data && !data.integrationStatus.aiConfigured ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <div className="font-semibold text-amber-300">
              GROQ_API_KEY is not configured on the server
            </div>
            <p className="mt-0.5 text-amber-200/80">
              Uploaded files will be stored safely and marked{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">failed</code>{" "}
              until <code className="rounded bg-black/30 px-1 py-0.5">GROQ_API_KEY</code>{" "}
              is added to <code className="rounded bg-black/30 px-1 py-0.5">.env.local</code>{" "}
              (ReceiptIQ never fabricates extraction results). You can still edit extracted fields manually or load the labeled Demo Fixtures on the Overview page.
            </p>
          </div>
        </div>
      ) : null}

      {/* Drag and Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length > 0) {
            enqueueFiles(e.dataTransfer.files);
          }
        }}
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-all ${
          dragging
            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
            : "border-[var(--border-strong)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              enqueueFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
          <UploadCloud className="h-6 w-6" />
        </div>
        <h2 className="text-sm font-semibold text-[var(--text-primary)]">
          Drop a pile of receipts here
        </h2>
        <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">
          Supports multiple JPG, JPEG, PNG images and PDF invoices up to 15 MB per file. Invalid or blurry files will never block healthy receipts in your batch.
        </p>
        <div className="mt-4 flex items-center gap-2.5">
          <Button
            type="button"
            variant="primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Browse Files
          </Button>
          {queue.length > 0 ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                queue.forEach((q) => {
                  if (q.previewUrl) URL.revokeObjectURL(q.previewUrl);
                });
                setQueue([]);
              }}
            >
              Clear Queue
            </Button>
          ) : null}
        </div>
      </div>

      {/* Batch Queue */}
      {queue.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Upload & Extraction Queue ({queue.length})</CardTitle>
            <span className="text-[11px] text-[var(--text-muted)]">
              Click Process Queue to run AI extraction & FX conversion
            </span>
          </CardHeader>
          <div className="divide-y divide-[var(--border-subtle)]">
            {queue.map((item) => (
              <div
                key={item.localId}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {item.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-14 w-14 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                      <FileText className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {item.file.name}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {(item.file.size / 1024).toFixed(1)} KB
                      </span>
                      {item.status === "queued" ? (
                        <Badge tone="neutral">Queued</Badge>
                      ) : item.status === "uploading" ? (
                        <Badge tone="indigo">Uploading</Badge>
                      ) : (
                        <ProcessingBadge status={item.status} />
                      )}
                    </div>

                    {/* Progress Bar */}
                    <div className="h-1.5 w-48 max-w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          item.status === "failed"
                            ? "bg-rose-500"
                            : item.status === "verified" || item.status === "extracted"
                            ? "bg-emerald-500"
                            : "bg-[var(--accent)]"
                        }`}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>

                    {item.error ? (
                      <p className="text-[11px] text-rose-400">{item.error}</p>
                    ) : null}

                    {item.receipt && item.receipt.processing_status !== "failed" ? (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                        <span>
                          {item.receipt.merchant_name || "Missing merchant"} ·{" "}
                          {item.receipt.receipt_date || "Missing date"} ·{" "}
                          {item.receipt.original_amount !== null
                            ? formatMoney(
                                item.receipt.original_amount,
                                item.receipt.original_currency || "USD"
                              )
                            : "Missing amount"}
                        </span>
                        {item.receipt.converted_amount !== null ? (
                          <span className="font-mono text-[var(--accent-text)]">
                            →{" "}
                            {formatMoney(
                              item.receipt.converted_amount,
                              item.receipt.reporting_currency
                            )}
                          </span>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {item.receipt ? (
                    <Link href={`/receipts/${item.receipt.id}`}>
                      <Button variant="secondary" size="sm">
                        Inspect & Edit
                      </Button>
                    </Link>
                  ) : null}
                  {item.status === "failed" && !item.validationError ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={batchRunning}
                      onClick={() => retryReceiptExtraction(item)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  ) : null}
                  <button
                    onClick={() => removeItem(item.localId)}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-rose-400"
                    aria-label="Remove file"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Sample Receipt Assets for Drag & Drop Testing */}
      {data?.demoFiles && data.demoFiles.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Synthetic Test Receipts (Download to Test Live Drag & Drop)</CardTitle>
            <Badge tone="neutral">7 Test Scenarios</Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {data.demoFiles.map((f) => (
              <a
                key={f.fileName}
                href={f.url}
                download={f.fileName}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs hover:border-[var(--border-strong)]"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-[var(--text-primary)]">
                    {f.label}
                  </div>
                  <div className="truncate text-[10px] text-[var(--text-muted)]">
                    {f.fileName}
                  </div>
                </div>
                <Download className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
              </a>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
