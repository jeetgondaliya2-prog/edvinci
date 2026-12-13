import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  buildReportSummary,
  generateExpenseCsv,
  generateExpensePdfBuffer,
  type ReportFilterOptions,
} from "@/lib/reports/generator";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const format = (sp.get("format") || "json").toLowerCase();

    const filters: ReportFilterOptions = {
      startDate: sp.get("startDate") || undefined,
      endDate: sp.get("endDate") || undefined,
      category: sp.get("category") || undefined,
      merchant: sp.get("merchant") || undefined,
      currency: sp.get("currency") || undefined,
      verificationStatus: sp.get("verificationStatus") || undefined,
      memberId: sp.get("memberId") || undefined,
      reportTitle: sp.get("reportTitle") || undefined,
    };

    const state = await db.readState();
    const summary = buildReportSummary(state, filters);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === "csv") {
      const csv = generateExpenseCsv(summary);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="ReceiptIQ-Report-${stamp}.csv"`,
        },
      });
    }

    if (format === "pdf") {
      const pdfBuf = generateExpensePdfBuffer(summary);
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="ReceiptIQ-Report-${stamp}.pdf"`,
        },
      });
    }

    return NextResponse.json({ summary });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate expense report.",
      },
      { status: 500 }
    );
  }
}
