import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { computeSettlementSummary } from "@/lib/splitting/engine";

const AVATAR_COLORS = [
  "#6366F1",
  "#0EA5E9",
  "#10B981",
  "#F59E0B",
  "#EC4899",
  "#8B5CF6",
];

const CreateMemberSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(150),
  role: z.string().trim().min(1).max(80).default("Member"),
  department: z.string().trim().min(1).max(80).default("General"),
});

export async function GET() {
  try {
    const state = await db.readState();
    const settlements = computeSettlementSummary(
      state.expense_splits,
      state.team_members,
      state.settings.reporting_currency
    );
    return NextResponse.json({
      team_members: state.team_members,
      expense_splits: state.expense_splits,
      settlements,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load team data." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await db.mutateState((state) => {
      if (
        state.team_members.some(
          (m) => m.email.toLowerCase() === parsed.data.email.toLowerCase()
        )
      ) {
        throw new Error("A team member with that email already exists.");
      }
      const member = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        department: parsed.data.department,
        avatar_color:
          AVATAR_COLORS[state.team_members.length % AVATAR_COLORS.length],
        created_at: new Date().toISOString(),
      };
      state.team_members.push(member);
      return {
        member,
        team_members: state.team_members,
        settlements: computeSettlementSummary(
          state.expense_splits,
          state.team_members,
          state.settings.reporting_currency
        ),
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add member." },
      { status: 400 }
    );
  }
}
