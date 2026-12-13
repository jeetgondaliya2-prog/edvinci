import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";

const ViolationStatusSchema = z.object({
  status: z.enum(["open", "acknowledged", "waived"]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const parsed = ViolationStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid violation status." }, { status: 400 });
    }

    const updated = await db.mutateState((state) => {
      const target = state.policy_violations.find((v) => v.id === id);
      if (!target) throw new Error("Policy violation not found.");
      target.status = parsed.data.status;
      return target;
    });

    return NextResponse.json({ violation: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update violation.";
    return NextResponse.json(
      { error: msg },
      { status: msg.includes("not found") ? 404 : 400 }
    );
  }
}
