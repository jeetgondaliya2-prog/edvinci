import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { computeSettlementSummary } from "@/lib/splitting/engine";

const ToggleSettledSchema = z.object({
  member_id: z.string().trim().min(1),
  is_settled: z.boolean(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ receiptId: string }> }
) {
  try {
    const { receiptId } = await params;
    const body = await req.json();
    const parsed = ToggleSettledSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid settlement payload." }, { status: 400 });
    }

    const result = await db.mutateState((state) => {
      const split = state.expense_splits.find((s) => s.receipt_id === receiptId);
      if (!split) throw new Error("Expense split not found.");
      const share = split.shares.find((sh) => sh.member_id === parsed.data.member_id);
      if (!share) throw new Error("Member share not found.");
      share.is_settled = parsed.data.is_settled;
      split.updated_at = new Date().toISOString();
      return {
        split,
        expense_splits: state.expense_splits,
        settlements: computeSettlementSummary(
          state.expense_splits,
          state.team_members,
          state.settings.reporting_currency
        ),
      };
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update share.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("not found") ? 404 : 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ receiptId: string }> }
) {
  try {
    const { receiptId } = await params;
    const result = await db.mutateState((state) => {
      state.expense_splits = state.expense_splits.filter(
        (s) => s.receipt_id !== receiptId
      );
      return {
        deleted: true,
        expense_splits: state.expense_splits,
        settlements: computeSettlementSummary(
          state.expense_splits,
          state.team_members,
          state.settings.reporting_currency
        ),
      };
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete split." },
      { status: 500 }
    );
  }
}
