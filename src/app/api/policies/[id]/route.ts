import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { evaluatePolicies } from "@/lib/policies/engine";

const UpdatePolicySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(300).nullable().optional(),
  max_amount: z.number().finite().nonnegative().optional(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  category: z.string().trim().max(80).nullable().optional(),
  is_active: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const parsed = UpdatePolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const result = await db.mutateState((state) => {
      const target = state.policies.find((p) => p.id === id);
      if (!target) throw new Error("Policy not found.");
      Object.assign(target, parsed.data, { updated_at: new Date().toISOString() });
      state.policy_violations = evaluatePolicies(state);
      return {
        policy: target,
        policies: state.policies,
        violations: state.policy_violations,
      };
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update policy.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("not found") ? 404 : 400 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const result = await db.mutateState((state) => {
      const exists = state.policies.some((p) => p.id === id);
      if (!exists) throw new Error("Policy not found.");
      state.policies = state.policies.filter((p) => p.id !== id);
      state.policy_violations = evaluatePolicies(state);
      return {
        deleted: true,
        policies: state.policies,
        violations: state.policy_violations,
      };
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete policy.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("not found") ? 404 : 500 }
    );
  }
}
