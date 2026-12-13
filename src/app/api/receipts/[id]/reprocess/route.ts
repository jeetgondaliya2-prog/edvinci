import { NextRequest, NextResponse } from "next/server";
import { reprocessReceipt } from "@/lib/receipts/pipeline";
import { GroqNotConfiguredError } from "@/lib/ai/groq-extractor";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const receipt = await reprocessReceipt(id);
    return NextResponse.json({ receipt });
  } catch (err) {
    const status =
      err instanceof GroqNotConfiguredError
        ? 503
        : err instanceof Error && err.message.includes("not found")
        ? 404
        : 500;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Reprocess failed." },
      { status }
    );
  }
}
