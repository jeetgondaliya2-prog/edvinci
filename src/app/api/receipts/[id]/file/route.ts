import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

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
    if (receipt.file_path === "manual:none") {
      return NextResponse.json(
        { error: "Manual expense entry has no uploaded receipt scan." },
        { status: 404 }
      );
    }
    const buffer = await db.readUploadedFile(receipt.file_path);
    if (!buffer) {
      return NextResponse.json(
        { error: "Original receipt file is unavailable in storage." },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": receipt.file_mime_type || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(
          receipt.file_name
        )}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream file." },
      { status: 500 }
    );
  }
}
