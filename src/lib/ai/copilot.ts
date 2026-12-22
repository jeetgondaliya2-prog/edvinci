import Groq from "groq-sdk";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "groq-sdk/resources/chat/completions";
import type { AppDatabaseState } from "@/lib/types";
import {
  executeCopilotTool,
  type ReceiptReference,
} from "@/lib/ai/copilot-tools";

const COPILOT_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_total_expenses",
      description:
        "Get total expenses in the reporting currency, receipt count, average expense, and monthly breakdown. Supports optional date filters.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string", description: "Optional YYYY-MM-DD start date" },
          end_date: { type: "string", description: "Optional YYYY-MM-DD end date" },
          status: {
            type: "string",
            description: "Optional verification status: verified, needs_review, flagged, unverified",
          },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_expenses_by_category",
      description: "Get spending totals and receipt counts grouped by expense category.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string" },
          end_date: { type: "string" },
          category: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_expenses_by_date_range",
      description:
        "List expenses within a date range, optionally filtered by category or minimum converted amount.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string", description: "YYYY-MM-DD start date" },
          end_date: { type: "string", description: "YYYY-MM-DD end date" },
          category: { type: "string" },
          min_amount: { type: "number" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_top_merchants",
      description: "Get top merchants ranked by total spend in reporting currency.",
      parameters: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Number of merchants to return (default 5)" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_duplicate_receipts",
      description: "Retrieve all receipts flagged as exact or likely duplicates.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_pending_receipts",
      description:
        "Retrieve all receipts that are not yet verified (unverified, needs_review, or flagged).",
      parameters: {
        type: "object",
        properties: {},
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_tax_summary",
      description: "Get total converted tax paid and per-receipt tax details.",
      parameters: {
        type: "object",
        properties: {
          start_date: { type: "string" },
          end_date: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_expenses_by_currency",
      description: "Get expense totals grouped by original receipt currency (e.g. USD, INR, EUR).",
      parameters: {
        type: "object",
        properties: {
          currency: { type: "string", description: "Optional 3-letter currency filter like USD" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_policy_violations",
      description: "Get expenses that violated active spending policies.",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", description: "Optional status: open, acknowledged, waived" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_receipt_details",
      description:
        "Search and retrieve detailed receipt records by ID, merchant name, or minimum/maximum converted amount.",
      parameters: {
        type: "object",
        properties: {
          receipt_id: { type: "string" },
          merchant_query: { type: "string" },
          min_amount: { type: "number" },
          max_amount: { type: "number" },
        },
      },
    },
  },
];

export interface CopilotResponse {
  status: "ok" | "missing_api_key";
  answer: string;
  toolsUsed: string[];
  references: ReceiptReference[];
  model?: string;
}

export async function runCopilotQuery(
  question: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  state: AppDatabaseState
): Promise<CopilotResponse> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    return {
      status: "missing_api_key",
      answer:
        "ReceiptIQ Copilot requires a server-side GROQ_API_KEY in .env.local to answer natural-language questions via Groq tool calling. Add GROQ_API_KEY and restart the server, or use the Deterministic Backend Tools panel to query your stored receipts directly.",
      toolsUsed: [],
      references: [],
    };
  }

  const primaryModel =
    process.env.GROQ_COPILOT_MODEL?.trim() || "llama-3.3-70b-versatile";
  const fallbackModel =
    process.env.GROQ_MODEL?.trim() || "meta-llama/llama-4-scout-17b-16e-instruct";
  let activeModel = primaryModel;
  const groq = new Groq({ apiKey });

  const todayIso = new Date().toISOString().slice(0, 10);
  const systemInstruction = `You are ReceiptIQ Copilot, a rigorous AI financial analyst assistant.
Today's date is ${todayIso}. The workspace reporting currency is ${state.settings.reporting_currency}.

STRICT RULES:
1. NEVER invent, estimate, or extrapolate financial amounts, receipt counts, merchants, or dates. ALWAYS call the provided backend tools to fetch verified figures.
2. If the stored data has 0 matching receipts or lacks required fields (e.g., missing tax or pending FX conversion), explicitly tell the user there is insufficient data instead of guessing.
3. For month comparisons or specific months (e.g. "March"), determine the appropriate YYYY-MM-DD range or call get_total_expenses to inspect monthly_breakdown across stored dates.
4. Be concise, well-formatted with bullet points or clean numbers, and cite the exact merchant names, dates, and amounts returned by the tools.
5. Do not fabricate receipt IDs.`;

  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemInstruction },
    ...history.slice(-8).map((msg) => ({
      role: msg.role,
      content: msg.content,
    })),
    { role: "user", content: question },
  ];

  const toolsUsed: string[] = [];
  const referenceMap = new Map<string, ReceiptReference>();

  for (let turn = 0; turn < 6; turn++) {
    let completion;
    try {
      completion = await groq.chat.completions.create({
        model: activeModel,
        messages,
        tools: COPILOT_TOOLS,
        tool_choice: "auto",
        temperature: 0.1,
      });
    } catch (err) {
      if (activeModel !== fallbackModel) {
        activeModel = fallbackModel;
        completion = await groq.chat.completions.create({
          model: activeModel,
          messages,
          tools: COPILOT_TOOLS,
          tool_choice: "auto",
          temperature: 0.1,
        });
      } else {
        throw err;
      }
    }

    const choice = completion.choices[0]?.message;
    if (!choice) break;

    if (choice.tool_calls && choice.tool_calls.length > 0) {
      messages.push({
        role: "assistant",
        content: choice.content ?? null,
        tool_calls: choice.tool_calls,
      });

      for (const tc of choice.tool_calls) {
        const name = tc.function.name;
        toolsUsed.push(name);
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = tc.function.arguments
            ? (JSON.parse(tc.function.arguments) as Record<string, unknown>)
            : {};
        } catch {
          parsedArgs = {};
        }

        const exec = executeCopilotTool(name, parsedArgs, state);
        for (const ref of exec.references) {
          referenceMap.set(ref.id, ref);
        }

        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(exec.data),
        });
      }
      continue;
    }

    const answer =
      choice.content?.trim() ||
      "I checked the stored receipts but could not generate a complete summary.";

    return {
      status: "ok",
      answer,
      toolsUsed: Array.from(new Set(toolsUsed)),
      references: Array.from(referenceMap.values()),
      model: activeModel,
    };
  }

  return {
    status: "ok",
    answer:
      "I reached the maximum tool-lookup steps while gathering receipt data. Please narrow your question slightly.",
    toolsUsed: Array.from(new Set(toolsUsed)),
    references: Array.from(referenceMap.values()),
    model: activeModel,
  };
}
