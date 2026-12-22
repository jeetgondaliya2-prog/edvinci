import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { bulkManageReceipts } from "@/lib/receipts/pipeline";

const BulkSchema = z.object({
  action: z.enum(["verify", "delete"]),
  receiptIds: z.array(z.string().trim().min(1)).min(1).max(500),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = BulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await bulkManageReceipts(
      parsed.data.action,
      parsed.data.receiptIds
    );
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk operation failed." },
      { status: 500 }
    );
  }
}
