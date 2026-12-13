import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { evaluatePolicies } from "@/lib/policies/engine";

const CreatePolicySchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(300).nullable().optional(),
  policy_type: z.enum([
    "category_limit",
    "restricted_category",
    "daily_limit",
    "monthly_limit",
    "custom_limit",
  ]),
  category: z.string().trim().max(80).nullable().optional(),
  max_amount: z.number().finite().nonnegative(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/),
  is_active: z.boolean().default(true),
});

export async function GET() {
  try {
    const state = await db.readState();
    return NextResponse.json({
      policies: state.policies,
      violations: state.policy_violations,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch policies." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreatePolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const result = await db.mutateState((state) => {
      const policy = {
        id: crypto.randomUUID(),
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        policy_type: parsed.data.policy_type,
        category: parsed.data.category ?? null,
        max_amount: parsed.data.max_amount,
        currency: parsed.data.currency,
        is_active: parsed.data.is_active,
        created_at: now,
        updated_at: now,
      };
      state.policies.push(policy);
      state.policy_violations = evaluatePolicies(state);
      return {
        policy,
        policies: state.policies,
        violations: state.policy_violations,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create policy." },
      { status: 500 }
    );
  }
}
