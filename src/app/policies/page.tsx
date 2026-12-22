"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Pencil, Plus, ShieldAlert, Trash2, X } from "lucide-react";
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
import {
  EXPENSE_CATEGORIES,
  REPORTING_CURRENCIES,
  type PolicyType,
} from "@/lib/types";
import { formatMoney } from "@/lib/utils";

export default function PoliciesPage() {
  const { data, refreshWorkspace, notify } = useWorkspace();

  const [name, setName] = useState("");
  const [policyType, setPolicyType] = useState<PolicyType>("category_limit");
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [maxAmount, setMaxAmount] = useState("1500");
  const [currency, setCurrency] = useState("INR");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAmount, setEditAmount] = useState("");

  const saveEditAmount = async (id: string) => {
    const val = Number(editAmount);
    if (!Number.isFinite(val) || val < 0) return;
    await fetch(`/api/policies/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ max_amount: val }),
    });
    setEditingId(null);
    await refreshWorkspace();
    notify("Policy limit updated and re-evaluated.", "success");
  };

  const createPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          policy_type: policyType,
          category:
            policyType === "category_limit" || policyType === "restricted_category"
              ? category
              : null,
          max_amount:
            policyType === "restricted_category" ? 0 : Number(maxAmount) || 0,
          currency,
          is_active: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add policy.");
      setName("");
      setDescription("");
      await refreshWorkspace();
      notify("Policy created and evaluated against all receipts.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to create policy.", "error");
    } finally {
      setSaving(false);
    }
  };

  const togglePolicy = async (id: string, isActive: boolean) => {
    await fetch(`/api/policies/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !isActive }),
    });
    await refreshWorkspace();
  };

  const deletePolicy = async (id: string) => {
    await fetch(`/api/policies/${id}`, { method: "DELETE" });
    await refreshWorkspace();
    notify("Policy deleted.", "info");
  };

  const updateViolationStatus = async (
    id: string,
    status: "open" | "acknowledged" | "waived"
  ) => {
    await fetch(`/api/policies/violations/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await refreshWorkspace();
    notify(`Violation marked as ${status}.`, "info");
  };

  const policies = data?.policies ?? [];
  const violations = data?.policy_violations ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
          Spending Policy Engine
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Configure deterministic category caps, restricted categories, daily/monthly ceilings, and custom receipt limits evaluated strictly on the backend.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Create Policy Form (4 cols) */}
        <Card className="lg:col-span-4 h-fit">
          <CardHeader>
            <CardTitle>Create Expense Policy</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={createPolicy} className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Policy Name
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Max Client Dinner Cap"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Rule Type
                </label>
                <Select
                  className="w-full"
                  value={policyType}
                  onChange={(e) => setPolicyType(e.target.value as PolicyType)}
                >
                  <option value="category_limit">Category Per-Receipt Cap</option>
                  <option value="restricted_category">Restricted Category</option>
                  <option value="daily_limit">Maximum Daily Spending</option>
                  <option value="monthly_limit">Maximum Monthly Spending</option>
                  <option value="custom_limit">Custom Single-Receipt Cap</option>
                </Select>
              </div>

              {policyType === "category_limit" ||
              policyType === "restricted_category" ? (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                    Target Category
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
              ) : null}

              {policyType !== "restricted_category" ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      Max Amount
                    </label>
                    <Input
                      type="number"
                      step="1"
                      min="0"
                      value={maxAmount}
                      onChange={(e) => setMaxAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                      Currency
                    </label>
                    <Select
                      className="w-full"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    >
                      {REPORTING_CURRENCIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>
              ) : null}

              <div>
                <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">
                  Description
                </label>
                <Input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional compliance notes"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={saving}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Policy & Re-Evaluate
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Active Policies + Violations (8 cols) */}
        <div className="space-y-5 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Configured Policies ({policies.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {policies.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-col gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {p.name}
                      </span>
                      <Badge tone={p.is_active ? "emerald" : "neutral"}>
                        {p.is_active ? "Active" : "Paused"}
                      </Badge>
                      <Badge tone="indigo">{p.policy_type.replace(/_/g, " ")}</Badge>
                      {p.category ? <Badge tone="sky">{p.category}</Badge> : null}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                      {p.policy_type === "restricted_category"
                        ? "All receipts in this category are flagged."
                        : `Limit: ${formatMoney(p.max_amount, p.currency)}`}
                      {p.description ? ` · ${p.description}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {editingId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <Input
                          type="number"
                          min="0"
                          className="h-8 w-24"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                        />
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => saveEditAmount(p.id)}
                        >
                          Save
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : p.policy_type !== "restricted_category" ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEditingId(p.id);
                          setEditAmount(String(p.max_amount));
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Cap
                      </Button>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => togglePolicy(p.id, p.is_active)}
                    >
                      {p.is_active ? "Pause" : "Enable"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deletePolicy(p.id)}
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-400" />
                <CardTitle>Detected Policy Violations ({violations.length})</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {violations.length === 0 ? (
                <p className="py-4 text-center text-xs text-emerald-400">
                  All receipts comply with active spending policies.
                </p>
              ) : (
                violations.map((v) => (
                  <div
                    key={v.id}
                    className="flex flex-col gap-3 rounded-lg border border-rose-500/25 bg-rose-500/5 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/receipts/${v.receipt_id}`}
                          className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]"
                        >
                          {v.receipt_merchant}
                        </Link>
                        <Badge tone="indigo">{v.policy_name}</Badge>
                        <Badge
                          tone={
                            v.status === "open"
                              ? "rose"
                              : v.status === "acknowledged"
                              ? "amber"
                              : "neutral"
                          }
                        >
                          {v.status}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        {v.reason}
                      </p>
                      <div className="flex flex-wrap gap-3 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                        <span>
                          Actual: {formatMoney(v.receipt_amount, v.currency)}
                        </span>
                        <span>
                          Allowed: {formatMoney(v.allowed_amount, v.currency)}
                        </span>
                        <span className="text-rose-400 font-semibold">
                          Excess: +{formatMoney(v.excess_amount, v.currency)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => updateViolationStatus(v.id, "acknowledged")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Acknowledge
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => updateViolationStatus(v.id, "waived")}
                      >
                        <X className="h-3.5 w-3.5" />
                        Waive
                      </Button>
                    </div>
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
