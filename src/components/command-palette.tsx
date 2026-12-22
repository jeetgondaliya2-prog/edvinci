"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Inbox,
  LayoutDashboard,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import { formatDateShort, formatMoney } from "@/lib/utils";

const ROUTE_COMMANDS = [
  { href: "/", label: "Overview Dashboard", group: "Navigate", icon: LayoutDashboard },
  { href: "/inbox", label: "Receipt Inbox & Triage", group: "Navigate", icon: Inbox },
  { href: "/upload", label: "Upload Receipts", group: "Navigate", icon: UploadCloud },
  { href: "/expenses", label: "Expenses Ledger", group: "Navigate", icon: Receipt },
  { href: "/assistant", label: "AI Expense Assistant", group: "Navigate", icon: Bot },
  { href: "/analytics", label: "Analytics & Forecasting", group: "Navigate", icon: BarChart3 },
  { href: "/reports", label: "Reports (CSV & PDF)", group: "Navigate", icon: FileSpreadsheet },
  { href: "/policies", label: "Policy Manager", group: "Navigate", icon: ShieldAlert },
  { href: "/team", label: "Team & Expense Splitting", group: "Navigate", icon: Users },
  { href: "/settings", label: "Workspace Settings", group: "Navigate", icon: Settings },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { data, runDemoAction } = useWorkspace();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const matchedRoutes = useMemo(
    () =>
      ROUTE_COMMANDS.filter((r) =>
        !q ? true : r.label.toLowerCase().includes(q) || r.href.includes(q)
      ),
    [q]
  );

  const matchedReceipts = useMemo(() => {
    const list = data?.receipts ?? [];
    if (!q) return list.slice(0, 5);
    return list
      .filter(
        (r) =>
          (r.merchant_name || "").toLowerCase().includes(q) ||
          r.file_name.toLowerCase().includes(q) ||
          (r.category || "").toLowerCase().includes(q) ||
          (r.invoice_number || "").toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [data, q]);

  if (!open) return null;

  const navigate = (href: string) => {
    setQuery("");
    onClose();
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to page, receipt, merchant, or action..."
            className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            onClick={onClose}
            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Close command palette"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {/* Quick Actions */}
          {!q || "export csv pdf demo".includes(q) || "load demo".includes(q) ? (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Quick Actions
              </div>
              <div className="space-y-0.5">
                <a
                  href="/api/reports/export?format=pdf"
                  onClick={onClose}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <span className="flex items-center gap-2">
                    <Download className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                    Download PDF Expense Report
                  </span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                </a>
                <a
                  href="/api/reports/export?format=csv"
                  onClick={onClose}
                  className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
                    Export Ledger as CSV
                  </span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                </a>
                <button
                  onClick={() => {
                    onClose();
                    runDemoAction("load");
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <FlaskConical className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    Load / Reset 7 Demo Fixtures
                  </span>
                  <ArrowRight className="h-3 w-3 text-[var(--text-muted)]" />
                </button>
              </div>
            </div>
          ) : null}

          {/* Matched Receipts */}
          {matchedReceipts.length > 0 ? (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Receipts ({matchedReceipts.length})
              </div>
              <div className="space-y-0.5">
                {matchedReceipts.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => navigate(`/receipts/${r.id}`)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-[var(--text-primary)]">
                        {r.merchant_name || r.file_name}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">
                        {formatDateShort(r.receipt_date)} · {r.category || "Uncategorized"}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-medium text-[var(--text-primary)] tabular-nums">
                      {r.converted_amount !== null
                        ? formatMoney(r.converted_amount, r.reporting_currency)
                        : r.original_amount !== null
                        ? formatMoney(
                            r.original_amount,
                            r.original_currency || r.reporting_currency
                          )
                        : "Missing"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {/* Pages */}
          {matchedRoutes.length > 0 ? (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Pages
              </div>
              <div className="space-y-0.5">
                {matchedRoutes.map((route) => {
                  const Icon = route.icon;
                  return (
                    <button
                      key={route.href}
                      onClick={() => navigate(route.href)}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Icon className="h-3.5 w-3.5" />
                        {route.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        {route.href}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
