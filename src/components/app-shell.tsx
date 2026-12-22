"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  Database,
  FileSpreadsheet,
  Inbox,
  LayoutDashboard,
  Menu,
  Moon,
  Receipt,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { REPORTING_CURRENCIES } from "@/lib/types";
import { useWorkspace } from "@/components/workspace-provider";
import { Badge, Select } from "@/components/ui/primitives";
import { CommandPalette } from "@/components/command-palette";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/inbox", label: "Receipt Inbox", icon: Inbox },
  { href: "/upload", label: "Upload Receipts", icon: UploadCloud },
  { href: "/expenses", label: "Expenses", icon: Receipt },
  { href: "/assistant", label: "AI Expense Assistant", icon: Bot },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/reports", label: "Reports", icon: FileSpreadsheet },
  { href: "/policies", label: "Policy Manager", icon: ShieldAlert },
  { href: "/team", label: "Team & Splitting", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function LedgerLogoMark() {
  return (
    <svg
      width="30"
      height="30"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path
        d="M10 8.5C10 7.94772 10.4477 7.5 11 7.5H21C21.5523 7.5 22 7.94772 22 8.5V23.8L19.5 22.1L17 23.8L14.5 22.1L12 23.8L10 22.4V8.5Z"
        stroke="white"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M13 12H19M13 15.5H19M13 19H16.5"
        stroke="white"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    data,
    mutating,
    theme,
    toggleTheme,
    searchQuery,
    setSearchQuery,
    switchReportingCurrency,
  } = useWorkspace();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  // Global Ctrl+K / Cmd+K shortcut + outside click close for notifications
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      } else if (e.key === "Escape") {
        setNotifOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onMouseDown);
    };
  }, []);

  const pendingCount = data?.analytics.pendingVerificationCount ?? 0;
  const duplicateCount = data?.analytics.duplicateCount ?? 0;
  const openViolations =
    data?.policy_violations.filter((v) => v.status === "open").length ?? 0;

  const notificationItems = useMemo(() => {
    if (!data) return [];
    const items: Array<{
      id: string;
      title: string;
      detail: string;
      href: string;
      severity: "critical" | "warning" | "info";
    }> = [];

    for (const r of data.receipts) {
      const unresolved = r.warnings.filter((w) => !w.resolved);
      if (unresolved.length > 0) {
        const hasCritical = unresolved.some((w) => w.severity === "critical");
        items.push({
          id: `w-${r.id}`,
          title: `${r.merchant_name || r.file_name}`,
          detail: `${unresolved.length} unresolved warning(s): ${unresolved[0].message}`,
          href: `/receipts/${r.id}`,
          severity: hasCritical ? "critical" : "warning",
        });
      }
    }

    for (const v of data.policy_violations.filter((pv) => pv.status === "open")) {
      items.push({
        id: `pv-${v.id}`,
        title: `Policy violated: ${v.policy_name}`,
        detail: `${v.receipt_merchant} exceeded limit by ${v.excess_amount} ${v.currency}`,
        href: "/policies",
        severity: "critical",
      });
    }

    return items.slice(0, 12);
  }, [data]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pathname !== "/inbox" && pathname !== "/expenses") {
      router.push(`/inbox?q=${encodeURIComponent(searchQuery)}`);
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[var(--bg-sidebar)] px-3 py-4">
      <div>
        {/* Brand */}
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="mb-6 flex items-center gap-2.5 px-2"
        >
          <LedgerLogoMark />
          <div>
            <div className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
              ReceiptIQ
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Expense Ledger
            </p>
          </div>
        </Link>

        {/* Nav Links */}
        <nav className="space-y-0.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href ||
                  pathname.startsWith(`${item.href}/`) ||
                  (item.href === "/inbox" && pathname.startsWith("/receipts/"));

            let badgeCount = 0;
            if (item.href === "/inbox") badgeCount = pendingCount;
            if (item.href === "/policies") badgeCount = openViolations;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition-colors",
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {badgeCount > 0 ? (
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                      item.href === "/policies" && openViolations > 0
                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-400"
                    )}
                  >
                    {badgeCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* System / Integration Footer */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
        <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
              <Database className="h-3.5 w-3.5" />
              Storage
            </span>
            <Badge
              tone={
                data?.integrationStatus.supabaseConfigured ? "emerald" : "sky"
              }
            >
              {data?.integrationStatus.supabaseConfigured
                ? "Supabase"
                : "Local Mode"}
            </Badge>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-secondary)]">Groq AI</span>
            <Badge
              tone={
                data?.integrationStatus.aiConfigured ? "emerald" : "amber"
              }
            >
              {data?.integrationStatus.aiConfigured
                ? "Connected"
                : "Key Needed"}
            </Badge>
          </div>
          {duplicateCount > 0 ? (
            <Link
              href="/inbox?filter=duplicates"
              className="mt-2 flex items-center gap-1.5 rounded border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-600 dark:text-rose-400 hover:bg-rose-500/20"
            >
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>{duplicateCount} duplicate alert(s)</span>
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-[var(--border-subtle)] lg:block sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex flex-1 items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full max-w-sm"
            >
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search merchants, invoices, categories..."
                className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-14 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="absolute right-1.5 top-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                title="Open command palette (Ctrl+K)"
              >
                ⌘K
              </button>
            </form>
          </div>

          <div className="flex items-center gap-2">
            {/* Reporting Currency Selector */}
            <div className="flex items-center gap-1.5">
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                Currency
              </span>
              <Select
                aria-label="Reporting currency"
                value={data?.settings.reporting_currency || "INR"}
                disabled={mutating}
                onChange={(e) => switchReportingCurrency(e.target.value)}
                className="h-8 text-xs font-medium"
              >
                {REPORTING_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>

            {/* Notifications */}
            <div ref={notifRef} className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-3.5 w-3.5" />
                {notificationItems.length > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {notificationItems.length}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2 shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-2.5 py-2">
                    <span className="text-xs font-semibold">
                      Expense Alerts ({notificationItems.length})
                    </span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto py-1">
                    {notificationItems.length === 0 ? (
                      <p className="px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                        No active alerts or pending issues.
                      </p>
                    ) : (
                      notificationItems.map((n) => (
                        <Link
                          key={n.id}
                          href={n.href}
                          onClick={() => setNotifOpen(false)}
                          className="block rounded-lg px-2.5 py-2 hover:bg-[var(--bg-subtle)]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                              {n.title}
                            </span>
                            <span
                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                n.severity === "critical"
                                  ? "bg-rose-500"
                                  : "bg-amber-500"
                              }`}
                            />
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                            {n.detail}
                          </p>
                        </Link>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Theme Switcher */}
            <button
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Toggle theme"
              title={`Switch to ${theme === "dark" ? "Light" : "Dark"} mode`}
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>

            {/* User Profile Pill */}
            <Link
              href="/settings"
              className="hidden items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 hover:bg-[var(--bg-subtle)] sm:flex"
            >
              <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--accent)] text-[10px] font-semibold text-white">
                {(data?.settings.user_name || "S").slice(0, 1).toUpperCase()}
              </div>
              <div className="text-left leading-tight">
                <div className="text-[11px] font-medium text-[var(--text-primary)]">
                  {data?.settings.user_name || "Workspace"}
                </div>
                <div className="text-[10px] text-[var(--text-muted)]">
                  {data?.settings.company_name || "ReceiptIQ"}
                </div>
              </div>
            </Link>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {children}
        </main>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
