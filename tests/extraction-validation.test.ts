import { describe, expect, it } from "vitest";
import {
  convertPdfToVisionInputs,
  parseAndValidateExtractionJson,
} from "@/lib/ai/groq-extractor";
import { computeTransparentConfidence } from "@/lib/validation/engine";
import { promises as fs } from "node:fs";
import path from "node:path";

describe("Groq Extraction JSON Schema, PDF Vision Conversion & Transparent Confidence", () => {
  it("parses valid structured extraction and normalizes category & currency", () => {
    const raw = JSON.stringify({
      merchant_name: "Blue Bottle Coffee",
      receipt_date: "2026-11-20",
      receipt_time: "09:15",
      total_amount: 124.5,
      currency: "usd",
      tax_amount: 11.5,
      subtotal: 113.0,
      category: "Coffee & Dining",
      payment_method: "Amex",
      invoice_number: "BBC-99204",
      merchant_address: "66 Mint St, San Francisco",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Sharp scan",
      line_items: [
        { description: "Pour Over", quantity: 4, unit_price: 8.5, total_price: 34 },
      ],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "clear",
        category: "clear",
      },
    });

    const parsed = parseAndValidateExtractionJson(raw);
    expect(parsed.currency).toBe("USD");
    expect(parsed.category).toBe("Meals & Dining");
    expect(parsed.total_amount).toBe(124.5);

    const conf = computeTransparentConfidence(
      {
        merchant_name: parsed.merchant_name,
        receipt_date: parsed.receipt_date,
        original_amount: parsed.total_amount,
        original_currency: parsed.currency,
        subtotal: parsed.subtotal,
        tax_amount: parsed.tax_amount,
        category: parsed.category,
        image_quality: parsed.image_quality,
        line_items: parsed.line_items.map((li, i) => ({
          id: String(i),
          receipt_id: "r1",
          description: li.description,
          quantity: li.quantity,
          unit_price: li.unit_price,
          total_price: li.total_price,
          sort_order: i,
        })),
      },
      parsed.field_readability
    );

    expect(conf.overall).toBeGreaterThanOrEqual(90);
    expect(conf.field_details.total_amount.reasons).toContain(
      "Subtotal + tax reconciles with total (+5)"
    );
  });

  it("preserves null for missing/unreadable fields on blurry receipts without guessing", () => {
    const raw = `\`\`\`json
    {
      "merchant_name": "Metro Express Cab",
      "receipt_date": "",
      "receipt_time": null,
      "total_amount": null,
      "currency": "",
      "tax_amount": null,
      "subtotal": null,
      "category": "Travel & Transport",
      "payment_method": null,
      "invoice_number": null,
      "merchant_address": null,
      "detected_language": "English",
      "image_quality": "blurry",
      "legibility_notes": "Total is smudged",
      "line_items": [],
      "warnings": ["Image blurry; total unreadable"],
      "field_readability": {
        "merchant_name": "partial",
        "receipt_date": "missing",
        "total_amount": "unreadable",
        "currency": "missing",
        "tax_amount": "missing",
        "category": "partial"
      }
    }
    \`\`\``;

    const parsed = parseAndValidateExtractionJson(raw);
    expect(parsed.receipt_date).toBeNull();
    expect(parsed.total_amount).toBeNull();
    expect(parsed.currency).toBeNull();
    expect(parsed.image_quality).toBe("blurry");

    const conf = computeTransparentConfidence(
      {
        merchant_name: parsed.merchant_name,
        receipt_date: parsed.receipt_date,
        original_amount: parsed.total_amount,
        original_currency: parsed.currency,
        subtotal: parsed.subtotal,
        tax_amount: parsed.tax_amount,
        category: parsed.category,
        image_quality: parsed.image_quality,
        line_items: [],
      },
      parsed.field_readability
    );
    expect(conf.overall).toBeLessThan(35);
    expect(conf.total_amount).toBe(0);
    expect(conf.receipt_date).toBe(0);
  });

  it("renders PDF receipts into PNG vision buffers for Groq Llama 4 Scout", async () => {
    const pdfBuf = await fs.readFile(
      path.join(process.cwd(), "public", "demo-receipts", "02-san-francisco-blue-bottle-usd.pdf")
    );
    const converted = await convertPdfToVisionInputs(pdfBuf);
    expect(converted.pagePngs.length).toBe(1);
    // PNG magic bytes 89 50 4E 47
    expect(converted.pagePngs[0].slice(0, 4).toString("hex")).toBe("89504e47");
  });

  it("normalizes European DD.MM.YYYY dates and prose-wrapped JSON payloads", () => {
    const raw = `Here is the extracted JSON:\n${JSON.stringify({
      merchant_name: "Hotel Mitte Berlin",
      receipt_date: "12.11.2026",
      total_amount: 148,
      currency: "EUR",
      image_quality: "clear",
      line_items: [],
      warnings: [],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "missing",
        category: "clear",
      },
    })}\nDone.`;

    const parsed = parseAndValidateExtractionJson(raw);
    expect(parsed.receipt_date).toBe("2026-11-12");
    expect(parsed.currency).toBe("EUR");
    expect(parsed.total_amount).toBe(148);
  });
});
