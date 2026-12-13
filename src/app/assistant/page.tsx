"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bot,
  Database,
  Loader2,
  Send,
  Sparkles,
  Wrench,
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
} from "@/components/ui/primitives";
import type { ReceiptReference } from "@/lib/ai/copilot-tools";
import { formatDateShort, formatMoney } from "@/lib/utils";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  references?: ReceiptReference[];
  missingKey?: boolean;
}

const SUGGESTED_QUESTIONS = [
  "What is my total expense across all receipts?",
  "What was my total food expense?",
  "Show my top five merchants.",
  "Which receipts are duplicates?",
  "How much tax did I pay?",
  "Compare my spending this month with last month.",
  "Which expenses exceeded my meal policy?",
  "How much did I spend in USD?",
  "Show all expenses above 5000 INR.",
  "Which receipts still need verification?",
];

const DIRECT_TOOLS = [
  { tool: "get_total_expenses", label: "Total & Monthly Spend" },
  { tool: "get_expenses_by_category", label: "Category Breakdown" },
  { tool: "get_top_merchants", label: "Top Merchants" },
  { tool: "get_duplicate_receipts", label: "Duplicate Receipts" },
  { tool: "get_pending_receipts", label: "Pending Verification" },
  { tool: "get_tax_summary", label: "Tax Summary" },
  { tool: "get_expenses_by_currency", label: "Spend by Currency" },
  { tool: "get_policy_violations", label: "Policy Violations" },
];

export default function AssistantPage() {
  const { data } = useWorkspace();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  const [toolResult, setToolResult] = useState<{
    tool: string;
    data: unknown;
    references: ReceiptReference[];
  } | null>(null);
  const [runningTool, setRunningTool] = useState<string | null>(null);

  const askCopilot = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: q,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Assistant request failed.");

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: json.answer,
          toolsUsed: json.toolsUsed || [],
          references: json.references || [],
          missingKey: json.status === "missing_api_key",
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Failed to reach ReceiptIQ Copilot.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const runDirectTool = async (tool: string) => {
    setRunningTool(tool);
    try {
      const res = await fetch("/api/assistant/tool", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, args: {} }),
      });
      const json = await res.json();
      if (res.ok) {
        setToolResult(json);
      }
    } finally {
      setRunningTool(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              ReceiptIQ Copilot
            </h1>
            <Badge tone="indigo">Tool-Grounded Groq AI</Badge>
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Ask financial questions across your receipts. Every number is computed by deterministic backend tools and cites exact receipt records.
          </p>
        </div>
        <Badge
          tone={data?.integrationStatus.aiConfigured ? "emerald" : "amber"}
        >
          {data?.integrationStatus.aiConfigured
            ? `Groq Ready (${data.integrationStatus.copilotModel})`
            : "GROQ_API_KEY Missing"}
        </Badge>
      </div>

      {data && !data.integrationStatus.aiConfigured ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <div className="font-semibold text-amber-300">
              GROQ_API_KEY is required for natural-language Copilot conversations
            </div>
            <p className="mt-0.5 text-amber-200/80">
              Add <code className="rounded bg-black/30 px-1">GROQ_API_KEY</code>{" "}
              to <code className="rounded bg-black/30 px-1">.env.local</code> to enable Groq AI function calling. You can still test every backend Copilot tool directly below using the Deterministic Tool Explorer.
            </p>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Chat Interface (8 cols) */}
        <Card className="flex flex-col lg:col-span-8 min-h-[540px]">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-[var(--accent-text)]" />
              <CardTitle>Conversational Expense Analyst</CardTitle>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              {data?.receipts.length ?? 0} receipts in context
            </span>
          </CardHeader>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="space-y-4 py-6">
                <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <Sparkles className="h-4 w-4 text-[var(--accent-text)]" />
                  <span>Try one of these financial queries:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {SUGGESTED_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => askCopilot(q)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col gap-2 ${
                    m.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-2xl rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-[var(--accent)] text-white"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    }`}
                  >
                    {m.content}
                  </div>

                  {m.toolsUsed && m.toolsUsed.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] text-[var(--text-muted)]">
                        Tools executed:
                      </span>
                      {m.toolsUsed.map((t) => (
                        <Badge key={t} tone="indigo">
                          <Wrench className="h-2.5 w-2.5" />
                          {t}
                        </Badge>
                      ))}
                    </div>
                  ) : null}

                  {m.references && m.references.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 max-w-2xl">
                      {m.references.slice(0, 8).map((ref) => (
                        <Link
                          key={ref.id}
                          href={`/receipts/${ref.id}`}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                        >
                          <span className="font-medium text-[var(--text-primary)]">
                            {ref.merchant_name || "Receipt"}
                          </span>
                          <span>· {formatDateShort(ref.receipt_date)}</span>
                          <span className="font-mono text-[var(--accent-text)]">
                            {ref.converted_amount !== null
                              ? formatMoney(
                                  ref.converted_amount,
                                  ref.reporting_currency
                                )
                              : ref.original_amount !== null
                              ? formatMoney(
                                  ref.original_amount,
                                  ref.original_currency || ref.reporting_currency
                                )
                              : "N/A"}
                          </span>
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))
            )}
            {sending ? (
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-text)]" />
                Running backend ledger tools & synthesizing answer...
              </div>
            ) : null}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askCopilot(input);
            }}
            className="flex items-center gap-2 border-t border-[var(--border-subtle)] p-3"
          >
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about spending, categories, taxes, duplicates, or policy violations..."
              disabled={sending}
            />
            <Button type="submit" variant="primary" disabled={sending || !input.trim()}>
              <Send className="h-3.5 w-3.5" />
              Ask
            </Button>
          </form>
        </Card>

        {/* Deterministic Tool Explorer (4 cols) */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[var(--accent-text)]" />
              <CardTitle>Deterministic Backend Tools</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[11px] text-[var(--text-secondary)]">
              Execute the exact server-side ledger tools used by Groq Copilot directly against stored data.
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {DIRECT_TOOLS.map((t) => (
                <Button
                  key={t.tool}
                  variant="secondary"
                  size="sm"
                  disabled={runningTool === t.tool}
                  onClick={() => runDirectTool(t.tool)}
                  className="justify-start text-[11px]"
                >
                  {t.label}
                </Button>
              ))}
            </div>

            {toolResult ? (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono font-semibold text-[var(--accent-text)]">
                    {toolResult.tool}()
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {toolResult.references.length} receipt ref(s)
                  </span>
                </div>
                <pre className="max-h-56 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-black/40 p-2.5 font-mono text-[10px] text-slate-300">
                  {JSON.stringify(toolResult.data, null, 2)}
                </pre>
                {toolResult.references.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {toolResult.references.slice(0, 6).map((ref) => (
                      <Link
                        key={ref.id}
                        href={`/receipts/${ref.id}`}
                        className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] hover:border-[var(--accent)]"
                      >
                        {ref.merchant_name || ref.id.slice(0, 6)}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
