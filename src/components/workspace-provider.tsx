"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import type {
  AuditLog,
  ExchangeRateRecord,
  ExpensePolicy,
  ExpenseSplit,
  PolicyViolation,
  Receipt,
  TeamMember,
  WorkspaceSettings,
} from "@/lib/types";
import type { AnalyticsSummary } from "@/lib/analytics/engine";
import type { IntegrationStatus } from "@/lib/db/config";
import type {
  MemberBalanceSummary,
  SettlementTransfer,
} from "@/lib/splitting/engine";

export interface DemoFileInfo {
  fileName: string;
  label: string;
  url: string;
}

export interface WorkspacePayload {
  settings: WorkspaceSettings;
  integrationStatus: IntegrationStatus;
  analytics: AnalyticsSummary;
  receipts: Receipt[];
  policies: ExpensePolicy[];
  policy_violations: PolicyViolation[];
  team_members: TeamMember[];
  expense_splits: ExpenseSplit[];
  settlements: {
    balances: MemberBalanceSummary[];
    transfers: SettlementTransfer[];
  };
  audit_logs: AuditLog[];
  exchange_rates: ExchangeRateRecord[];
  demoFiles: DemoFileInfo[];
}

export interface ToastItem {
  id: string;
  tone: "info" | "success" | "error";
  message: string;
}

interface WorkspaceContextValue {
  data: WorkspacePayload | null;
  loading: boolean;
  mutating: boolean;
  error: string | null;
  theme: "dark" | "light";
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  toggleTheme: () => void;
  refreshWorkspace: () => Promise<void>;
  switchReportingCurrency: (currency: string) => Promise<void>;
  updateSettings: (patch: Partial<WorkspaceSettings>) => Promise<void>;
  runDemoAction: (action: "load" | "clear_demo" | "clear_all") => Promise<void>;
  syncPendingFx: () => Promise<void>;
  notify: (message: string, tone?: ToastItem["tone"]) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [searchQuery, setSearchQuery] = useState("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (message: string, tone: ToastItem["tone"] = "info") => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  // Sync theme with documentElement class without synchronous setState in effect
  useEffect(() => {
    const applySavedTheme = () => {
      try {
        const saved = localStorage.getItem("receiptiq-theme");
        const initial = saved === "light" ? "light" : "dark";
        document.documentElement.classList.remove("dark", "light");
        document.documentElement.classList.add(initial);
        setTheme(initial);
      } catch {
        document.documentElement.classList.add("dark");
      }
    };
    const id = requestAnimationFrame(applySavedTheme);
    return () => cancelAnimationFrame(id);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("receiptiq-theme", next);
      } catch {
        // ignore
      }
      document.documentElement.classList.remove("dark", "light");
      document.documentElement.classList.add(next);
      return next;
    });
  }, []);

  const refreshWorkspace = useCallback(async () => {
    try {
      const res = await fetch("/api/workspace", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load workspace.");
      }
      setData(json as WorkspacePayload);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load workspace."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/workspace", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load workspace.");
        return json as WorkspacePayload;
      })
      .then((json) => {
        if (!active) return;
        setData(json);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load workspace."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = useCallback(
    async (patch: Partial<WorkspaceSettings>) => {
      setMutating(true);
      try {
        const res = await fetch("/api/workspace", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to update settings.");
        await refreshWorkspace();
        notify("Workspace settings updated.", "success");
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to update settings.";
        notify(msg, "error");
        throw err;
      } finally {
        setMutating(false);
      }
    },
    [notify, refreshWorkspace]
  );

  const switchReportingCurrency = useCallback(
    async (currency: string) => {
      setMutating(true);
      try {
        const res = await fetch("/api/workspace", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reporting_currency: currency }),
        });
        const json = await res.json();
        if (!res.ok)
          throw new Error(json.error || "Currency conversion failed.");
        await refreshWorkspace();
        notify(
          `Reporting currency switched to ${currency} using historical FX rates.`,
          "success"
        );
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Currency update failed.",
          "error"
        );
      } finally {
        setMutating(false);
      }
    },
    [notify, refreshWorkspace]
  );

  const runDemoAction = useCallback(
    async (action: "load" | "clear_demo" | "clear_all") => {
      setMutating(true);
      try {
        const res = await fetch("/api/demo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Demo operation failed.");
        await refreshWorkspace();
        if (action === "load") {
          notify(
            "Loaded 7 labeled demonstration receipts with historical FX rates.",
            "success"
          );
        } else if (action === "clear_demo") {
          notify("Cleared demo fixture receipts.", "info");
        } else {
          notify("Cleared all workspace receipts.", "info");
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Demo action failed.",
          "error"
        );
      } finally {
        setMutating(false);
      }
    },
    [notify, refreshWorkspace]
  );

  const syncPendingFx = useCallback(async () => {
    setMutating(true);
    try {
      const res = await fetch("/api/fx/sync", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "FX sync failed.");
      await refreshWorkspace();
      notify(
        `Historical FX rates synced (${json.pendingCount} remaining pending).`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "FX sync failed.", "error");
    } finally {
      setMutating(false);
    }
  }, [notify, refreshWorkspace]);

  return (
    <WorkspaceContext.Provider
      value={{
        data,
        loading,
        mutating,
        error,
        theme,
        searchQuery,
        setSearchQuery,
        toggleTheme,
        refreshWorkspace,
        switchReportingCurrency,
        updateSettings,
        runDemoAction,
        syncPendingFx,
        notify,
      }}
    >
      {children}
      {/* Subtle toast stack */}
      {toasts.length > 0 ? (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-lg backdrop-blur-md ${
                t.tone === "error"
                  ? "border-rose-500/40 bg-rose-950/90 text-rose-100"
                  : t.tone === "success"
                  ? "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              }`}
            >
              {t.message}
            </div>
          ))}
        </div>
      ) : null}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
