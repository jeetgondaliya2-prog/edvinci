import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { changeReportingCurrency } from "@/lib/receipts/pipeline";

export async function POST() {
  try {
    const state = await db.readState();
    const updated = await changeReportingCurrency(state.settings.reporting_currency);
    return NextResponse.json({
      reportingCurrency: updated.settings.reporting_currency,
      pendingCount: updated.receipts.filter((r) => r.conversion_status === "pending").length,
      receipts: updated.receipts,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync FX rates." },
      { status: 500 }
    );
  }
}
