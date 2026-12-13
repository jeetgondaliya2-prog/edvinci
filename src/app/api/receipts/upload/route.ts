import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ingestAndProcessReceipt } from "@/lib/receipts/pipeline";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const rawFiles = [
      ...formData.getAll("files"),
      ...formData.getAll("file"),
    ].filter((v): v is File => v instanceof File);

    if (rawFiles.length === 0) {
      return NextResponse.json(
        { error: "No files uploaded. Attach one or more JPG, PNG, or PDF files." },
        { status: 400 }
      );
    }

    const results: Array<{
      fileName: string;
      ok: boolean;
      receipt?: unknown;
      error?: string;
    }> = [];

    // Process each file sequentially or independently so one bad file never blocks the batch,
    // and sequential ingestion ensures duplicate detection catches intra-batch duplicates accurately!
    for (const file of rawFiles) {
      try {
        const arrayBuf = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        const receipt = await ingestAndProcessReceipt({
          fileName: file.name || "receipt",
          mimeType: file.type || "",
          size: file.size,
          buffer,
        });
        results.push({
          fileName: file.name,
          ok: receipt.processing_status !== "failed",
          receipt,
          error: receipt.error_message || undefined,
        });
      } catch (err) {
        results.push({
          fileName: file.name,
          ok: false,
          error:
            err instanceof Error ? err.message : "Failed to process receipt file.",
        });
      }
    }

    const state = await db.readState();
    return NextResponse.json({
      results,
      totalUploaded: rawFiles.length,
      succeededCount: results.filter((r) => r.ok).length,
      failedCount: results.filter((r) => !r.ok).length,
      receiptsCount: state.receipts.length,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error processing upload batch.",
      },
      { status: 500 }
    );
  }
}
