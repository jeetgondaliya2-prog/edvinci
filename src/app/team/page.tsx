"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Plus, Trash2, Users } from "lucide-react";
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
import { formatMoney } from "@/lib/utils";

export default function TeamSplittingPage() {
  const { data, refreshWorkspace, notify } = useWorkspace();

  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRole, setMemberRole] = useState("Engineer");
  const [memberDept, setMemberDept] = useState("Product");

  const [selectedReceiptId, setSelectedReceiptId] = useState("");
  const [paidById, setPaidById] = useState("");
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [selectedMemberIdsOverride, setSelectedMemberIdsOverride] = useState<string[] | null>(null);
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const receipts = useMemo(
    () =>
      (data?.receipts ?? []).filter(
        (r) => r.converted_amount !== null || r.original_amount !== null
      ),
    [data]
  );
  const members = useMemo(() => data?.team_members ?? [], [data]);
  const splits = data?.expense_splits ?? [];
  const settlements = data?.settlements ?? { balances: [], transfers: [] };
  const reportingCurrency = data?.settings.reporting_currency || "INR";

  const effectiveReceiptId = selectedReceiptId || receipts[0]?.id || "";
  const effectivePaidById = paidById || members[0]?.id || "";
  const selectedMemberIds = useMemo(
    () => selectedMemberIdsOverride ?? members.map((m) => m.id),
    [members, selectedMemberIdsOverride]
  );

  const activeReceipt = receipts.find((r) => r.id === effectiveReceiptId) ?? null;
  const activeTotal =
    activeReceipt?.converted_amount ?? activeReceipt?.original_amount ?? 0;
  const activeCurrency =
    activeReceipt?.converted_amount !== null
      ? activeReceipt?.reporting_currency || reportingCurrency
      : activeReceipt?.original_currency || reportingCurrency;

  const populateCustomFromExistingOrEqual = (
    recId: string,
    total: number,
    memberIds: string[]
  ) => {
    const existing = splits.find((s) => s.receipt_id === recId);
    const nextMap: Record<string, string> = {};
    if (existing) {
      for (const sh of existing.shares) {
        nextMap[sh.member_id] = String(sh.amount);
      }
    } else if (memberIds.length > 0 && total > 0) {
      const equalShare = (total / memberIds.length).toFixed(2);
      for (const id of memberIds) {
        nextMap[id] = equalShare;
      }
    }
    setCustomAmounts(nextMap);
  };

  const deleteSplit = async (receiptId: string) => {
    await fetch(`/api/splits/${receiptId}`, { method: "DELETE" });
    await refreshWorkspace();
    notify("Removed expense split.", "info");
  };

  const customSum = selectedMemberIds.reduce(
    (sum, id) => sum + (Number(customAmounts[id]) || 0),
    0
  );

  const addMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim() || !memberEmail.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: memberName.trim(),
          email: memberEmail.trim(),
          role: memberRole.trim() || "Member",
          department: memberDept.trim() || "General",
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add team member.");
      setMemberName("");
      setMemberEmail("");
      await refreshWorkspace();
      notify("Team member added.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to add member.", "error");
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (id: string) => {
    await fetch(`/api/team/${id}`, { method: "DELETE" });
    setSelectedMemberIdsOverride((prev) =>
      prev ? prev.filter((x) => x !== id) : null
    );
    await refreshWorkspace();
  };

  const saveSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReceipt) return;
    setSaving(true);
    try {
      const body =
        splitMode === "equal"
          ? {
              receipt_id: activeReceipt.id,
              paid_by_member_id: effectivePaidById || null,
              split_mode: "equal",
              member_ids: selectedMemberIds,
            }
          : {
              receipt_id: activeReceipt.id,
              paid_by_member_id: effectivePaidById || null,
              split_mode: "custom",
              custom_shares: selectedMemberIds.map((id) => ({
                member_id: id,
                amount: Number(customAmounts[id]) || 0,
              })),
            };

      const res = await fetch("/api/splits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save split.");
      await refreshWorkspace();
      notify("Expense split saved and settlements updated.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save split.", "error");
    } finally {
      setSaving(false);
    }
  };

  const toggleShareSettled = async (
    receiptId: string,
    memberId: string,
    current: boolean
  ) => {
    await fetch(`/api/splits/${receiptId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ member_id: memberId, is_settled: !current }),
    });
    await refreshWorkspace();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
          Team & Expense Splitting
        </h1>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Assign shared receipts across team members using exact cent/paise-reconciled equal or custom splits, and compute who owes whom.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Team Members Directory (4 cols) */}
        <Card className="lg:col-span-4 h-fit">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--accent-text)]" />
              <CardTitle>Team Members ({members.length})</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                      style={{ backgroundColor: m.avatar_color }}
                    >
                      {m.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                        {m.name}
                      </div>
                      <div className="truncate text-[10px] text-[var(--text-muted)]">
                        {m.role} · {m.email}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => removeMember(m.id)}
                    className="p-1 text-[var(--text-muted)] hover:text-rose-400"
                    aria-label={`Remove ${m.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={addMember}
              className="space-y-2 border-t border-[var(--border-subtle)] pt-3"
            >
              <div className="text-xs font-semibold">Add Team Member</div>
              <Input
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="Full name"
                required
              />
              <Input
                type="email"
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="Email address"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value)}
                  placeholder="Role"
                />
                <Input
                  value={memberDept}
                  onChange={(e) => setMemberDept(e.target.value)}
                  placeholder="Department"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                disabled={saving}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Member
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Split Editor & Settlement Summary (8 cols) */}
        <div className="space-y-5 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Assign & Split Receipt</CardTitle>
              {activeReceipt ? (
                <Badge tone="indigo">
                  Total: {formatMoney(activeTotal, activeCurrency)}
                </Badge>
              ) : null}
            </CardHeader>
            <CardContent>
              {receipts.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Upload receipts first to split expenses among team members.
                </p>
              ) : (
                <form onSubmit={saveSplit} className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Select Receipt
                      </label>
                      <Select
                        className="w-full"
                        value={effectiveReceiptId}
                        onChange={(e) => {
                          const nextId = e.target.value;
                          setSelectedReceiptId(nextId);
                          const nextRec = receipts.find((r) => r.id === nextId);
                          const nextTot =
                            nextRec?.converted_amount ?? nextRec?.original_amount ?? 0;
                          if (splitMode === "custom") {
                            populateCustomFromExistingOrEqual(
                              nextId,
                              nextTot,
                              selectedMemberIds
                            );
                          }
                        }}
                      >
                        {receipts.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.merchant_name || r.file_name} (
                            {formatMoney(
                              r.converted_amount ?? r.original_amount,
                              r.converted_amount !== null
                                ? r.reporting_currency
                                : r.original_currency || reportingCurrency
                            )}
                            )
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Paid By
                      </label>
                      <Select
                        className="w-full"
                        value={effectivePaidById}
                        onChange={(e) => setPaidById(e.target.value)}
                      >
                        {members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[var(--text-secondary)]">
                        Split Mode
                      </label>
                      <Select
                        className="w-full"
                        value={splitMode}
                        onChange={(e) => {
                          const nextMode = e.target.value as "equal" | "custom";
                          setSplitMode(nextMode);
                          if (nextMode === "custom" && activeReceipt) {
                            populateCustomFromExistingOrEqual(
                              activeReceipt.id,
                              activeTotal,
                              selectedMemberIds
                            );
                          }
                        }}
                      >
                        <option value="equal">Equal Split (Exact Remainder)</option>
                        <option value="custom">Custom Amounts</option>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-[var(--text-secondary)]">
                      Participants ({selectedMemberIds.length} selected)
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {members.map((m) => {
                        const checked = selectedMemberIds.includes(m.id);
                        return (
                          <div
                            key={m.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                          >
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const base =
                                    selectedMemberIdsOverride ??
                                    members.map((x) => x.id);
                                  if (e.target.checked) {
                                    setSelectedMemberIdsOverride(
                                      base.includes(m.id)
                                        ? base
                                        : [...base, m.id]
                                    );
                                  } else {
                                    setSelectedMemberIdsOverride(
                                      base.filter((id) => id !== m.id)
                                    );
                                  }
                                }}
                              />
                              <span>{m.name}</span>
                            </label>

                            {splitMode === "custom" && checked ? (
                              <Input
                                type="number"
                                step="0.01"
                                className="w-28 h-7"
                                placeholder="0.00"
                                value={customAmounts[m.id] || ""}
                                onChange={(e) =>
                                  setCustomAmounts((prev) => ({
                                    ...prev,
                                    [m.id]: e.target.value,
                                  }))
                                }
                              />
                            ) : checked && selectedMemberIds.length > 0 ? (
                              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                                ~
                                {formatMoney(
                                  activeTotal / selectedMemberIds.length,
                                  activeCurrency
                                )}
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    {splitMode === "custom" ? (
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Custom sum:{" "}
                        <strong className="font-mono">
                          {formatMoney(customSum, activeCurrency)}
                        </strong>{" "}
                        / {formatMoney(activeTotal, activeCurrency)}
                      </div>
                    ) : null}
                  </div>

                  <Button type="submit" variant="primary" disabled={saving}>
                    Save Split Allocation
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>

          {/* Who Owes Whom Settlements */}
          <Card>
            <CardHeader>
              <CardTitle>Member Balances &amp; Settlements</CardTitle>
              <Badge tone="sky">
                {settlements.transfers.length} pending transfer(s)
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              {settlements.balances.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {settlements.balances.map((b) => (
                    <div
                      key={b.member_id}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                    >
                      <div className="font-semibold text-[var(--text-primary)]">
                        {b.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <span>Paid: {formatMoney(b.total_paid, reportingCurrency)}</span>
                        <span>Owed: {formatMoney(b.total_owed, reportingCurrency)}</span>
                      </div>
                      <div
                        className={`mt-1.5 font-mono text-xs font-semibold tabular-nums ${
                          b.net_balance > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : b.net_balance < 0
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-[var(--text-secondary)]"
                        }`}
                      >
                        Net: {b.net_balance > 0 ? "+" : ""}
                        {formatMoney(b.net_balance, reportingCurrency)}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {settlements.transfers.length === 0 ? (
                <p className="text-xs text-emerald-400">
                  All assigned splits are settled. No outstanding transfers.
                </p>
              ) : (
                <div className="space-y-2">
                  {settlements.transfers.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">
                          {t.from_name}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        <span className="font-semibold text-[var(--text-primary)]">
                          {t.to_name}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-[var(--accent-text)] tabular-nums">
                        {formatMoney(t.amount, t.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Split History & Per-Share Settlement Toggles */}
              {splits.length > 0 ? (
                <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                  <div className="text-xs font-semibold">Split Breakdowns</div>
                  {splits.map((s) => {
                    const rec = data?.receipts.find((r) => r.id === s.receipt_id);
                    const payer = members.find(
                      (m) => m.id === s.paid_by_member_id
                    );
                    return (
                      <div
                        key={s.id}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`/receipts/${s.receipt_id}`}
                            className="font-semibold hover:text-[var(--accent-text)]"
                          >
                            {rec?.merchant_name || s.receipt_id.slice(0, 8)}
                          </Link>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold tabular-nums">
                              {formatMoney(s.total_amount, s.currency)} · Paid by{" "}
                              {payer?.name || "Unknown"}
                            </span>
                            <button
                              type="button"
                              onClick={() => deleteSplit(s.receipt_id)}
                              className="rounded p-1 text-[var(--text-muted)] hover:text-rose-500 cursor-pointer"
                              aria-label="Remove split"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {s.shares.map((sh) => (
                            <button
                              key={sh.member_id}
                              onClick={() =>
                                toggleShareSettled(
                                  s.receipt_id,
                                  sh.member_id,
                                  sh.is_settled
                                )
                              }
                              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] cursor-pointer ${
                                sh.is_settled
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>
                                {sh.member_name}: {formatMoney(sh.amount, s.currency)} (
                                {sh.percentage}%)
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
