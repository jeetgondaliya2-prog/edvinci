"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Database,
  FlaskConical,
  History,
  KeyRound,
  Save,
  Trash2,
} from "lucide-react";
import { useWorkspace } from "@/components/workspace-provider";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Select,
} from "@/components/ui/primitives";
import { REPORTING_CURRENCIES } from "@/lib/types";

export default function SettingsPage() {
  const {
    data,
    mutating,
    updateSettings,
    switchReportingCurrency,
    runDemoAction,
  } = useWorkspace();

  const [draftCompanyName, setDraftCompanyName] = useState<string | null>(null);
  const [draftReportPrefix, setDraftReportPrefix] = useState<string | null>(null);
  const [draftUserName, setDraftUserName] = useState<string | null>(null);
  const [draftUserEmail, setDraftUserEmail] = useState<string | null>(null);
  const [draftCurrency, setDraftCurrency] = useState<string | null>(null);

  const companyName = draftCompanyName ?? data?.settings.company_name ?? "";
  const reportPrefix =
    draftReportPrefix ?? data?.settings.report_title_prefix ?? "";
  const userName = draftUserName ?? data?.settings.user_name ?? "";
  const userEmail = draftUserEmail ?? data?.settings.user_email ?? "";
  const reportingCurrency =
    draftCurrency ?? data?.settings.reporting_currency ?? "INR";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      data?.settings.reporting_currency &&
      reportingCurrency !== data.settings.reporting_currency
    ) {
      await switchReportingCurrency(reportingCurrency);
    }
    await updateSettings({
      company_name: companyName.trim(),
      report_title_prefix: reportPrefix.trim(),
      user_name: userName.trim(),
      user_email: userEmail.trim(),
    });
    setDraftCompanyName(null);
    setDraftReportPrefix(null);
    setDraftUserName(null);
    setDraftUserEmail(null);
    setDraftCurrency(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
          Workspace Settings & Integrations
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Configure workspace metadata, reporting currency, Groq AI &amp; Supabase integration status, and demonstration fixtures.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Workspace Preferences */}
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Organization & Reporting Preferences</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Company / Organization Name (Shown on PDF Reports)
                </label>
                <Input
                  value={companyName}
                  onChange={(e) => setDraftCompanyName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Default Report Title Prefix
                </label>
                <Input
                  value={reportPrefix}
                  onChange={(e) => setDraftReportPrefix(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Owner Name
                  </label>
                  <Input
                    value={userName}
                    onChange={(e) => setDraftUserName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Owner Email
                  </label>
                  <Input
                    type="email"
                    value={userEmail}
                    onChange={(e) => setDraftUserEmail(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Default Reporting Currency
                </label>
                <Select
                  className="w-full"
                  value={reportingCurrency}
                  onChange={(e) => setDraftCurrency(e.target.value)}
                >
                  {REPORTING_CURRENCIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="submit" variant="primary" disabled={mutating}>
                <Save className="h-3.5 w-3.5" />
                Save Settings
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* System Diagnostics */}
        <div className="space-y-5 lg:col-span-6">
          <Card>
            <CardHeader>
              <CardTitle>Backend Integrations & Environment Status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4 text-[var(--accent-text)]" />
                  <div>
                    <div className="font-semibold">Groq AI Multimodal & Copilot API</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Server-side env var: GROQ_API_KEY (Vision:{" "}
                      {data?.integrationStatus.aiModel || "meta-llama/llama-4-scout-17b-16e-instruct"} · Copilot:{" "}
                      {data?.integrationStatus.copilotModel || "llama-3.3-70b-versatile"})
                    </div>
                  </div>
                </div>
                <Badge
                  tone={
                    data?.integrationStatus.aiConfigured ? "emerald" : "amber"
                  }
                >
                  {data?.integrationStatus.aiConfigured
                    ? "Configured"
                    : "Not Set"}
                </Badge>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="flex items-center gap-2.5">
                  <Database className="h-4 w-4 text-sky-400" />
                  <div>
                    <div className="font-semibold">Persistence Mode</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {data?.integrationStatus.supabaseConfigured
                        ? "Connected to Supabase PostgreSQL & Storage"
                        : "Local durable persistence (data/receiptiq-db.json). Set NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY for Supabase."}
                    </div>
                  </div>
                </div>
                <Badge
                  tone={
                    data?.integrationStatus.supabaseConfigured ? "emerald" : "sky"
                  }
                >
                  {data?.integrationStatus.supabaseConfigured
                    ? "Supabase"
                    : "Local File"}
                </Badge>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <div>
                    <div className="font-semibold">Frankfurter Historical FX API</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      Live central-bank historical rates cached in exchange_rates
                    </div>
                  </div>
                </div>
                <Badge tone="emerald">Active</Badge>
              </div>
            </CardContent>
          </Card>

          {/* Demo Dataset Controls */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[var(--accent-text)]" />
                <CardTitle>Demo Mode & Workspace Reset</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-[var(--text-secondary)]">
                Load or reset the 7 clearly labeled synthetic demonstration receipts (INR, USD PDF, EUR German, JPY Japanese, Blurry/Cropped, Exact Duplicate, and Missing Tax).
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={mutating}
                  onClick={() => runDemoAction("load")}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Load / Reset Demo Dataset
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={mutating}
                  onClick={() => runDemoAction("clear_demo")}
                >
                  Clear Demo Receipts Only
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={mutating}
                  onClick={() => runDemoAction("clear_all")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear All Receipts
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Workspace Audit Log */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--text-secondary)]" />
            <CardTitle>
              Workspace Audit Trail ({data?.audit_logs.length ?? 0})
            </CardTitle>
          </div>
          <span className="text-[11px] text-[var(--text-muted)]">
            Latest extractions, edits, verifications &amp; currency switches
          </span>
        </CardHeader>
        <div className="max-h-72 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {(data?.audit_logs ?? []).length === 0 ? (
            <p className="px-5 py-6 text-center text-xs text-[var(--text-muted)]">
              No workspace activity logged yet.
            </p>
          ) : (
            (data?.audit_logs ?? []).slice(0, 25).map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-1 px-5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <span className="font-medium text-[var(--text-primary)]">
                    {log.actor}
                  </span>{" "}
                  <span className="text-[var(--text-secondary)]">
                    {log.field_name
                      ? `changed ${log.field_name}: ${log.old_value} → ${log.new_value}`
                      : `${log.action}${log.new_value ? ` (${log.new_value})` : ""}`}
                  </span>
                  {log.reason ? (
                    <span className="ml-2 text-[11px] text-[var(--text-muted)]">
                      — {log.reason}
                    </span>
                  ) : null}
                </div>
                <span className="shrink-0 font-mono text-[10px] text-[var(--text-muted)]">
                  {log.created_at.slice(0, 19).replace("T", " ")}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
