import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createManualReceipt } from "@/lib/receipts/pipeline";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const receipt = await createManualReceipt(body);
    return NextResponse.json({ receipt }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create expense." },
      { status: 400 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const state = await db.readState();
    const sp = req.nextUrl.searchParams;
    const q = sp.get("q")?.trim().toLowerCase() || "";
    const category = sp.get("category") || "";
    const status = sp.get("status") || "";
    const currency = sp.get("currency") || "";

    let receipts = state.receipts;
    if (q) {
      receipts = receipts.filter(
        (r) =>
          (r.merchant_name || "").toLowerCase().includes(q) ||
          r.file_name.toLowerCase().includes(q) ||
          (r.category || "").toLowerCase().includes(q) ||
          (r.invoice_number || "").toLowerCase().includes(q) ||
          r.line_items.some((li) => li.description.toLowerCase().includes(q))
      );
    }
    if (category && category !== "ALL") {
      receipts = receipts.filter((r) => (r.category || "Uncategorized") === category);
    }
    if (status && status !== "ALL") {
      if (status === "duplicates") {
        receipts = receipts.filter(
          (r) =>
            r.duplicate_status === "exact_duplicate" ||
            r.duplicate_status === "likely_duplicate"
        );
      } else if (status === "pending") {
        receipts = receipts.filter((r) => r.verification_status !== "verified");
      } else {
        receipts = receipts.filter((r) => r.verification_status === status);
      }
    }
    if (currency && currency !== "ALL") {
      receipts = receipts.filter(
        (r) => (r.original_currency || "").toUpperCase() === currency.toUpperCase()
      );
    }

    return NextResponse.json({
      receipts,
      reportingCurrency: state.settings.reporting_currency,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch receipts." },
      { status: 500 }
    );
  }
}
