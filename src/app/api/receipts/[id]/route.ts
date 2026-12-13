import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { evaluatePolicies } from "@/lib/policies/engine";
import { applyManualReceiptUpdate } from "@/lib/receipts/pipeline";
import { validateReceiptRecord } from "@/lib/validation/engine";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const state = await db.readState();
    const receipt = state.receipts.find((r) => r.id === id);
    if (!receipt) {
      return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
    }
    const auditLogs = state.audit_logs.filter((l) => l.receipt_id === id);
    const violations = state.policy_violations.filter((v) => v.receipt_id === id);
    const split = state.expense_splits.find((s) => s.receipt_id === id) ?? null;
    const duplicateOf = receipt.duplicate_of_receipt_id
      ? state.receipts.find((r) => r.id === receipt.duplicate_of_receipt_id) ?? null
      : null;

    return NextResponse.json({
      receipt,
      auditLogs,
      violations,
      split,
      duplicateOf,
      reportingCurrency: state.settings.reporting_currency,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load receipt." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const updated = await applyManualReceiptUpdate(id, body);
    const state = await db.readState();
    return NextResponse.json({
      receipt: updated,
      auditLogs: state.audit_logs.filter((l) => l.receipt_id === id),
      violations: state.policy_violations.filter((v) => v.receipt_id === id),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update receipt.";
    const status = message.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const snapshot = await db.readState();
    const existing = snapshot.receipts.find((r) => r.id === id);
    if (!existing) {
      return NextResponse.json({ error: "Receipt not found." }, { status: 404 });
    }

    await db.deleteUploadedFile(existing.file_path);

    await db.mutateState((state) => {
      state.receipts = state.receipts.filter((r) => r.id !== id);
      state.expense_splits = state.expense_splits.filter(
        (s) => s.receipt_id !== id
      );
      // Revalidate remaining receipts so any receipt referencing the deleted one as duplicate updates cleanly
      for (const rec of state.receipts) {
        if (rec.duplicate_of_receipt_id === id) {
          rec.duplicate_of_receipt_id = null;
          rec.duplicate_status = "none";
          rec.duplicate_confidence = null;
          const val = validateReceiptRecord(rec, state.receipts);
          rec.warnings = val.warnings;
          rec.duplicate_status = val.duplicate.duplicate_status;
          rec.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
          rec.duplicate_confidence = val.duplicate.duplicate_confidence;
          rec.verification_status = val.verification_status;
          rec.processing_status = val.processing_status;
        }
      }
      state.policy_violations = evaluatePolicies(state);
      state.audit_logs.unshift({
        id: crypto.randomUUID(),
        receipt_id: null,
        actor: state.settings.user_name || "User",
        action: "receipt_deleted",
        field_name: null,
        old_value: `${existing.merchant_name || existing.file_name} (${id})`,
        new_value: null,
        reason: null,
        created_at: new Date().toISOString(),
      });
    });

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete receipt." },
      { status: 500 }
    );
  }
}
