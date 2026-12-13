import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  buildEqualSplitShares,
  computeSettlementSummary,
  validateCustomSplitShares,
} from "@/lib/splitting/engine";

const SaveSplitSchema = z.object({
  receipt_id: z.string().trim().min(1),
  paid_by_member_id: z.string().trim().nullable(),
  split_mode: z.enum(["equal", "custom"]),
  member_ids: z.array(z.string()).optional(),
  custom_shares: z
    .array(
      z.object({
        member_id: z.string(),
        amount: z.number().finite().nonnegative(),
        is_settled: z.boolean().optional(),
      })
    )
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = SaveSplitSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await db.mutateState((state) => {
      const receipt = state.receipts.find((r) => r.id === parsed.data.receipt_id);
      if (!receipt) throw new Error("Receipt not found.");

      const totalAmount =
        receipt.converted_amount ?? receipt.original_amount ?? null;
      if (totalAmount === null) {
        throw new Error(
          "Cannot split a receipt whose total amount has not been set."
        );
      }

      const currency =
        receipt.converted_amount !== null
          ? receipt.reporting_currency
          : receipt.original_currency || state.settings.reporting_currency;

      const memberMap = new Map(state.team_members.map((m) => [m.id, m]));
      let shares;

      if (parsed.data.split_mode === "equal") {
        const ids = parsed.data.member_ids ?? [];
        const selected = ids
          .map((id) => memberMap.get(id))
          .filter((m): m is NonNullable<typeof m> => Boolean(m));
        if (selected.length === 0) {
          throw new Error("Select at least one team member to split equally.");
        }
        shares = buildEqualSplitShares(
          totalAmount,
          currency,
          selected.map((m) => ({ member_id: m.id, member_name: m.name })),
          parsed.data.paid_by_member_id
        );
      } else {
        const custom = parsed.data.custom_shares ?? [];
        const enriched = custom.map((s) => {
          const m = memberMap.get(s.member_id);
          if (!m) throw new Error(`Unknown team member ${s.member_id}`);
          return {
            member_id: m.id,
            member_name: m.name,
            amount: s.amount,
            is_settled: s.is_settled,
          };
        });
        shares = validateCustomSplitShares(
          totalAmount,
          currency,
          enriched,
          parsed.data.paid_by_member_id
        );
      }

      const existingIdx = state.expense_splits.findIndex(
        (s) => s.receipt_id === receipt.id
      );
      const splitRecord = {
        id:
          existingIdx >= 0
            ? state.expense_splits[existingIdx].id
            : crypto.randomUUID(),
        receipt_id: receipt.id,
        paid_by_member_id: parsed.data.paid_by_member_id,
        split_mode: parsed.data.split_mode,
        total_amount: totalAmount,
        currency,
        shares,
        updated_at: new Date().toISOString(),
      };

      if (existingIdx >= 0) state.expense_splits[existingIdx] = splitRecord;
      else state.expense_splits.push(splitRecord);

      return {
        split: splitRecord,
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
      { error: err instanceof Error ? err.message : "Failed to save split." },
      { status: 400 }
    );
  }
}
