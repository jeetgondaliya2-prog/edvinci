import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { computeSettlementSummary } from "@/lib/splitting/engine";

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await db.mutateState((state) => {
      const exists = state.team_members.some((m) => m.id === id);
      if (!exists) throw new Error("Team member not found.");
      state.team_members = state.team_members.filter((m) => m.id !== id);
      return {
        deleted: true,
        team_members: state.team_members,
        settlements: computeSettlementSummary(
          state.expense_splits,
          state.team_members,
          state.settings.reporting_currency
        ),
      };
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to remove member.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("not found") ? 404 : 500 }
    );
  }
}
