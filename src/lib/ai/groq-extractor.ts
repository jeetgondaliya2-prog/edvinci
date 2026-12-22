import Groq from "groq-sdk";
import * as mupdf from "mupdf";
import {
  AiExtractionSchema,
  EXPENSE_CATEGORIES,
  type AiExtractionOutput,
} from "@/lib/types";

export class GroqNotConfiguredError extends Error {
  constructor() {
    super(
      "GROQ_API_KEY is not set on the server. Add GROQ_API_KEY to .env.local to enable live Groq multimodal extraction."
    );
    this.name = "GroqNotConfiguredError";
  }
}

const EXTRACTION_PROMPT = `You are a forensic financial document extraction engine for ReceiptIQ.
Analyze the attached receipt/invoice image(s) (and any extracted PDF text layer if provided) and return ONLY a single valid JSON object matching this exact schema:

{
  "merchant_name": string | null,
  "receipt_date": "YYYY-MM-DD" | null,
  "receipt_time": string | null,
  "total_amount": number | null,
  "currency": "3-letter ISO-4217 code e.g. INR, USD, EUR, GBP, JPY" | null,
  "tax_amount": number | null,
  "subtotal": number | null,
  "category": "${EXPENSE_CATEGORIES.join(" | ")}" | null,
  "payment_method": string | null,
  "invoice_number": string | null,
  "merchant_address": string | null,
  "detected_language": string | null,
  "image_quality": "clear" | "blurry" | "cropped" | "unreadable" | "unknown",
  "legibility_notes": string | null,
  "line_items": [
    {
      "description": string,
      "quantity": number | null,
      "unit_price": number | null,
      "total_price": number | null
    }
  ],
  "warnings": string[],
  "field_readability": {
    "merchant_name": "clear" | "partial" | "unreadable" | "missing",
    "receipt_date": "clear" | "partial" | "unreadable" | "missing",
    "total_amount": "clear" | "partial" | "unreadable" | "missing",
    "currency": "clear" | "partial" | "unreadable" | "missing",
    "tax_amount": "clear" | "partial" | "unreadable" | "missing",
    "category": "clear" | "partial" | "unreadable" | "missing"
  }
}

STRICT RULES:
1. NEVER invent, guess, or extrapolate missing numbers, dates, or currencies. If a field is cropped, blurred, smudged, or absent, return null for that field and explain why in "warnings".
2. Do NOT confuse subtotal, tax/VAT/GST/tips, and grand total. "total_amount" must strictly be the final payable total; "subtotal" is pre-tax; "tax_amount" is total tax (sum CGST+SGST or VAT if itemized).
3. Support receipts in ANY language (English, French, German, Spanish, Japanese, Hindi, etc.). Keep or clarify merchant_name faithfully, normalize line items, and record "detected_language".
4. Format "receipt_date" strictly as YYYY-MM-DD. Infer DD/MM vs MM/DD only when unambiguous from locale/address/month name; otherwise flag in warnings. If unreadable or missing, return null.
5. Format "currency" as a 3-letter ISO-4217 code (INR, USD, EUR, GBP, JPY, AUD, CAD, etc.). Only output a currency code when explicit symbols/codes/country tax labels make it unambiguous (e.g. "₹", "Rs.", "GSTIN" -> INR; "€", "MwSt", "TVA" -> EUR; "$" with US state/ZIP -> USD). If currency is illegible or ambiguous, return null and add a warning.
6. Assess "image_quality" honestly: "clear", "blurry", "cropped", or "unreadable".
7. Report factual "field_readability" ("clear" | "partial" | "unreadable" | "missing") for each key field.
8. If the image is blank, corrupted, or not a receipt/invoice, set image_quality="unreadable", critical fields to null, and add a clear warning.`;

function normalizeCategory(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const exact = EXPENSE_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (
    lower.includes("meal") ||
    lower.includes("food") ||
    lower.includes("dining") ||
    lower.includes("restaurant") ||
    lower.includes("coffee")
  ) {
    return "Meals & Dining";
  }
  if (
    lower.includes("travel") ||
    lower.includes("flight") ||
    lower.includes("train") ||
    lower.includes("uber") ||
    lower.includes("taxi") ||
    lower.includes("transport") ||
    lower.includes("fuel")
  ) {
    return "Travel & Transport";
  }
  if (
    lower.includes("hotel") ||
    lower.includes("lodg") ||
    lower.includes("accom") ||
    lower.includes("stay")
  ) {
    return "Accommodation";
  }
  if (
    lower.includes("soft") ||
    lower.includes("saas") ||
    lower.includes("cloud") ||
    lower.includes("subscrip")
  ) {
    return "Software & SaaS";
  }
  if (lower.includes("office") || lower.includes("station")) {
    return "Office Supplies";
  }
  if (
    lower.includes("util") ||
    lower.includes("telecom") ||
    lower.includes("internet") ||
    lower.includes("phone")
  ) {
    return "Utilities & Telecom";
  }
  if (
    lower.includes("equip") ||
    lower.includes("hardw") ||
    lower.includes("laptop")
  ) {
    return "Equipment & Hardware";
  }
  if (
    lower.includes("prof") ||
    lower.includes("legal") ||
    lower.includes("consult")
  ) {
    return "Professional Services";
  }
  if (
    lower.includes("health") ||
    lower.includes("pharm") ||
    lower.includes("med")
  ) {
    return "Healthcare & Pharmacy";
  }
  return "Other";
}

function normalizeIsoDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  // Support YYYY/MM/DD
  const slashYmd = /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(s);
  if (slashYmd) {
    return `${slashYmd[1]}-${slashYmd[2].padStart(2, "0")}-${slashYmd[3].padStart(2, "0")}`;
  }
  // Support unambiguous DD.MM.YYYY or DD-MM-YYYY or DD/MM/YYYY when day > 12
  const dmy = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(s);
  if (dmy) {
    const a = Number(dmy[1]);
    const b = Number(dmy[2]);
    if (a > 12 && b <= 12) {
      return `${dmy[3]}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    }
    if (b > 12 && a <= 12) {
      return `${dmy[3]}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
    }
    // Dots almost universally signify DD.MM.YYYY (e.g. German/European receipts)
    if (s.includes(".") && a <= 31 && b <= 12) {
      return `${dmy[3]}-${String(b).padStart(2, "0")}-${String(a).padStart(2, "0")}`;
    }
  }
  return null;
}

function toNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const num = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function parseAndValidateExtractionJson(rawText: string): AiExtractionOutput {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  const slice =
    jsonStart >= 0 && jsonEnd > jsonStart
      ? cleaned.slice(jsonStart, jsonEnd + 1)
      : cleaned;

  const rawParsed = JSON.parse(slice) as Record<string, unknown>;

  const rawLineItems = Array.isArray(rawParsed.line_items)
    ? rawParsed.line_items
        .map((item) => {
          if (!item || typeof item !== "object") return null;
          const obj = item as Record<string, unknown>;
          const desc =
            typeof obj.description === "string" ? obj.description.trim() : "";
          if (!desc) return null;
          return {
            description: desc,
            quantity: toNullableNumber(obj.quantity),
            unit_price: toNullableNumber(obj.unit_price),
            total_price: toNullableNumber(obj.total_price),
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
    : [];

  const sanitized = {
    ...rawParsed,
    merchant_name:
      typeof rawParsed.merchant_name === "string" && rawParsed.merchant_name.trim()
        ? rawParsed.merchant_name.trim()
        : null,
    receipt_date: normalizeIsoDate(rawParsed.receipt_date),
    receipt_time:
      typeof rawParsed.receipt_time === "string" && rawParsed.receipt_time.trim()
        ? rawParsed.receipt_time.trim()
        : null,
    total_amount: toNullableNumber(rawParsed.total_amount),
    tax_amount: toNullableNumber(rawParsed.tax_amount),
    subtotal: toNullableNumber(rawParsed.subtotal),
    currency:
      typeof rawParsed.currency === "string" && rawParsed.currency.trim()
        ? rawParsed.currency.trim().toUpperCase()
        : null,
    payment_method:
      typeof rawParsed.payment_method === "string" && rawParsed.payment_method.trim()
        ? rawParsed.payment_method.trim()
        : null,
    invoice_number:
      typeof rawParsed.invoice_number === "string" && rawParsed.invoice_number.trim()
        ? rawParsed.invoice_number.trim()
        : null,
    merchant_address:
      typeof rawParsed.merchant_address === "string" && rawParsed.merchant_address.trim()
        ? rawParsed.merchant_address.trim()
        : null,
    detected_language:
      typeof rawParsed.detected_language === "string" && rawParsed.detected_language.trim()
        ? rawParsed.detected_language.trim()
        : null,
    legibility_notes:
      typeof rawParsed.legibility_notes === "string" && rawParsed.legibility_notes.trim()
        ? rawParsed.legibility_notes.trim()
        : null,
    category: normalizeCategory(
      typeof rawParsed.category === "string" ? rawParsed.category : null
    ),
    line_items: rawLineItems,
  };

  const result = AiExtractionSchema.safeParse(sanitized);
  if (!result.success) {
    throw new Error(
      `Extracted JSON failed validation: ${result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }
  return result.data;
}

/**
 * Renders PDF pages into PNG buffers (max 5 pages for Groq vision limit)
 * and extracts any embedded text layer via pure-WASM MuPDF.
 */
export async function convertPdfToVisionInputs(pdfBuffer: Buffer): Promise<{
  pagePngs: Buffer[];
  extractedText: string;
}> {
  const doc = mupdf.Document.openDocument(pdfBuffer, "application/pdf");
  const totalPages = doc.countPages();
  const maxPages = Math.min(totalPages, 5);
  const pagePngs: Buffer[] = [];
  const textParts: string[] = [];

  for (let i = 0; i < maxPages; i++) {
    const page = doc.loadPage(i);
    const pixmap = page.toPixmap(
      mupdf.Matrix.scale(2, 2),
      mupdf.ColorSpace.DeviceRGB,
      false,
      true
    );
    pagePngs.push(Buffer.from(pixmap.asPNG()));
    const txt = page.toStructuredText("preserve-whitespace").asText().trim();
    if (txt) {
      textParts.push(`--- Page ${i + 1} ---\n${txt}`);
    }
  }

  return {
    pagePngs,
    extractedText: textParts.join("\n\n").slice(0, 6000),
  };
}

export async function extractReceiptWithGroq(
  fileBuffer: Buffer,
  mimeType: string
): Promise<AiExtractionOutput> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new GroqNotConfiguredError();
  }

  const model =
    process.env.GROQ_MODEL?.trim() || "meta-llama/llama-4-scout-17b-16e-instruct";
  const groq = new Groq({ apiKey });

  const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;

  const contentParts: Array<
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string } }
  > = [];

  if (normalizedMime === "application/pdf") {
    const { pagePngs, extractedText } = await convertPdfToVisionInputs(fileBuffer);
    if (pagePngs.length === 0) {
      throw new Error("PDF document contains 0 renderable pages.");
    }
    contentParts.push({
      type: "text",
      text: extractedText
        ? `${EXTRACTION_PROMPT}\n\nPDF Embedded Text Layer (cross-check against rendered page images):\n${extractedText}`
        : EXTRACTION_PROMPT,
    });
    for (const png of pagePngs) {
      contentParts.push({
        type: "image_url",
        image_url: {
          url: `data:image/png;base64,${png.toString("base64")}`,
        },
      });
    }
  } else {
    contentParts.push({ type: "text", text: EXTRACTION_PROMPT });
    contentParts.push({
      type: "image_url",
      image_url: {
        url: `data:${normalizedMime};base64,${fileBuffer.toString("base64")}`,
      },
    });
  }

  const completion = await groq.chat.completions.create({
    model,
    messages: [
      {
        role: "user",
        content: contentParts,
      },
    ],
    temperature: 0.1,
    response_format: { type: "json_object" },
  });

  const text = completion.choices[0]?.message?.content;
  if (!text) {
    throw new Error("Groq returned an empty extraction response.");
  }

  return parseAndValidateExtractionJson(text);
}
