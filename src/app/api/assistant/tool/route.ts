import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { executeCopilotTool } from "@/lib/ai/copilot-tools";

const ToolSchema = z.object({
  tool: z.string().trim().min(1),
  args: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ToolSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid tool request." }, { status: 400 });
    }
    const state = await db.readState();
    const result = executeCopilotTool(parsed.data.tool, parsed.data.args, state);
    return NextResponse.json({
      tool: parsed.data.tool,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run backend tool." },
      { status: 500 }
    );
  }
}
