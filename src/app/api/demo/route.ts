import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { clearAllReceipts, loadDemoDataset } from "@/lib/demo/fixtures";
import { computeAnalytics } from "@/lib/analytics/engine";

const DemoActionSchema = z.object({
  action: z.enum(["load", "clear_demo", "clear_all"]).default("load"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = DemoActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid demo action." }, { status: 400 });
    }

    let state;
    if (parsed.data.action === "load") {
      state = await loadDemoDataset();
    } else if (parsed.data.action === "clear_demo") {
      state = await clearAllReceipts(true);
    } else {
      state = await clearAllReceipts(false);
    }

    return NextResponse.json({
      action: parsed.data.action,
      receiptsCount: state.receipts.length,
      analytics: computeAnalytics(state),
      receipts: state.receipts,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Demo operation failed." },
      { status: 500 }
    );
  }
}
