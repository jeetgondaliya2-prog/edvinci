import crypto from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { convertReceiptAmount, type FetchLike } from "@/lib/fx/frankfurter";
import { evaluatePolicies } from "@/lib/policies/engine";
import { buildEqualSplitShares } from "@/lib/splitting/engine";
import {
  computeTransparentConfidence,
  validateReceiptRecord,
} from "@/lib/validation/engine";
import type {
  AiExtractionOutput,
  AppDatabaseState,
  Receipt,
  ReceiptLineItem,
} from "@/lib/types";

interface DemoFixtureBlueprint {
  fileName: string;
  mimeType: string;
  demoLabel: string;
  extracted: AiExtractionOutput;
}

const DEMO_BLUEPRINTS: DemoFixtureBlueprint[] = [
  {
    fileName: "01-bengaluru-third-wave-coffee-inr.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · Indian GST Receipt (INR)",
    extracted: {
      merchant_name: "Third Wave Coffee Roasters",
      receipt_date: "2026-11-18",
      receipt_time: "13:42",
      total_amount: 1843.04,
      currency: "INR",
      tax_amount: 281.14,
      subtotal: 1561.9,
      category: "Meals & Dining",
      payment_method: "Corporate Visa **** 4821",
      invoice_number: "TWC-BLR-2026-8841",
      merchant_address: "Indiranagar 100ft Rd, Bengaluru, KA 560038",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Crisp Indian GST tax invoice with CGST + SGST breakdown.",
      line_items: [
        { description: "Cold Brew Tonic", quantity: 2, unit_price: 290, total_price: 580 },
        { description: "Avocado Sourdough Toast", quantity: 2, unit_price: 370, total_price: 740 },
        { description: "Almond Croissant", quantity: 1, unit_price: 241.9, total_price: 241.9 },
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
    },
  },
  {
    fileName: "02-san-francisco-blue-bottle-usd.pdf",
    mimeType: "application/pdf",
    demoLabel: "Demo Fixture · US PDF Receipt (USD)",
    extracted: {
      merchant_name: "Blue Bottle Coffee & Roastery",
      receipt_date: "2026-11-20",
      receipt_time: "09:15",
      total_amount: 124.5,
      currency: "USD",
      tax_amount: 11.5,
      subtotal: 113.0,
      category: "Meals & Dining",
      payment_method: "Amex Platinum **** 1004",
      invoice_number: "BBC-SF-99204",
      merchant_address: "66 Mint St, San Francisco, CA 94103, USA",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Clear PDF receipt.",
      line_items: [
        { description: "Single Origin Pour Over", quantity: 4, unit_price: 8.5, total_price: 34 },
        { description: "Espresso Flight", quantity: 3, unit_price: 9, total_price: 27 },
        { description: "Whole Bean Reserve Bag", quantity: 2, unit_price: 26, total_price: 52 },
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
    },
  },
  {
    fileName: "03-berlin-hotel-eur.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · German Hotel Receipt (EUR)",
    extracted: {
      merchant_name: "Hotel Mitte Berlin GmbH",
      receipt_date: "2026-11-12",
      receipt_time: "08:20",
      total_amount: 148.0,
      currency: "EUR",
      tax_amount: 9.68,
      subtotal: 138.32,
      category: "Accommodation",
      payment_method: "Firmenkreditkarte Mastercard",
      invoice_number: "HMB-2026-4419",
      merchant_address: "Friedrichstrasse 112, 10117 Berlin, Deutschland",
      detected_language: "German",
      image_quality: "clear",
      legibility_notes: "German VAT (MwSt 7%) hotel invoice.",
      line_items: [
        { description: "Business Einzelzimmer (Single Room)", quantity: 1, unit_price: 128.04, total_price: 128.04 },
        { description: "Frühstücksbuffet (Breakfast Buffet)", quantity: 1, unit_price: 10.28, total_price: 10.28 },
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
    },
  },
  {
    fileName: "04-tokyo-shinkansen-jpy.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · Japanese Rail Receipt (JPY)",
    extracted: {
      merchant_name: "JR東海 (JR Central)",
      receipt_date: "2026-10-28",
      receipt_time: "10:05",
      total_amount: 14170,
      currency: "JPY",
      tax_amount: 1288,
      subtotal: 12882,
      category: "Travel & Transport",
      payment_method: "Corporate Credit Card",
      invoice_number: "JRC-20261028-7731",
      merchant_address: "Tokyo Station Shinkansen Gate, Tokyo, Japan",
      detected_language: "Japanese",
      image_quality: "clear",
      legibility_notes: "Japanese Shinkansen receipt (Tokyo -> Kyoto).",
      line_items: [
        { description: "Shinkansen Nozomi Reserved Ticket (Tokyo → Kyoto)", quantity: 1, unit_price: 12882, total_price: 12882 },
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
    },
  },
  {
    fileName: "05-blurry-cropped-taxi-receipt.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · Blurry / Cropped Receipt",
    extracted: {
      merchant_name: "Metro Express Cab",
      receipt_date: "2026-12-01",
      receipt_time: null,
      total_amount: null,
      currency: null,
      tax_amount: null,
      subtotal: null,
      category: "Travel & Transport",
      payment_method: null,
      invoice_number: null,
      merchant_address: "Airport Pickup Gate 4",
      detected_language: "English",
      image_quality: "blurry",
      legibility_notes: "Severe Gaussian blur and right/bottom crop; total amount and currency are smudged.",
      line_items: [],
      warnings: [
        "Image is blurry and cropped; total amount and currency symbol could not be read reliably.",
      ],
      field_readability: {
        merchant_name: "partial",
        receipt_date: "partial",
        total_amount: "unreadable",
        currency: "missing",
        tax_amount: "missing",
        category: "partial",
      },
    },
  },
  {
    fileName: "06-duplicate-third-wave-coffee-inr.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · Exact Duplicate Receipt",
    extracted: {
      merchant_name: "Third Wave Coffee Roasters",
      receipt_date: "2026-11-18",
      receipt_time: "13:42",
      total_amount: 1843.04,
      currency: "INR",
      tax_amount: 281.14,
      subtotal: 1561.9,
      category: "Meals & Dining",
      payment_method: "Corporate Visa **** 4821",
      invoice_number: "TWC-BLR-2026-8841",
      merchant_address: "Indiranagar 100ft Rd, Bengaluru, KA 560038",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Duplicate upload of Third Wave Coffee receipt.",
      line_items: [
        { description: "Cold Brew Tonic", quantity: 2, unit_price: 290, total_price: 580 },
        { description: "Avocado Sourdough Toast", quantity: 2, unit_price: 370, total_price: 740 },
        { description: "Almond Croissant", quantity: 1, unit_price: 241.9, total_price: 241.9 },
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
    },
  },
  {
    fileName: "07-london-office-supplies-missing-tax.png",
    mimeType: "image/png",
    demoLabel: "Demo Fixture · Missing Tax Breakdown (GBP)",
    extracted: {
      merchant_name: "Paperchase & Co London",
      receipt_date: "2026-12-03",
      receipt_time: "16:18",
      total_amount: 68.4,
      currency: "GBP",
      tax_amount: null,
      subtotal: null,
      category: "Office Supplies",
      payment_method: null,
      invoice_number: "PC-LON-55312",
      merchant_address: "214 Tottenham Court Rd, London W1T 7PT, UK",
      detected_language: "English",
      image_quality: "clear",
      legibility_notes: "Customer receipt copy omits VAT tax breakdown.",
      line_items: [
        { description: "Moleskine Hardcover A5", quantity: 2, unit_price: 18, total_price: 36 },
        { description: "USB-C Hub Adapter", quantity: 1, unit_price: 24.4, total_price: 24.4 },
        { description: "Pilot G2 Gel Pens", quantity: 4, unit_price: 2, total_price: 8 },
      ],
      warnings: ["Tax breakdown is not printed on the customer copy."],
      field_readability: {
        merchant_name: "clear",
        receipt_date: "clear",
        total_amount: "clear",
        currency: "clear",
        tax_amount: "missing",
        category: "clear",
      },
    },
  },
];

export const DEMO_RECEIPT_DOWNLOADS = DEMO_BLUEPRINTS.map((b) => ({
  fileName: b.fileName,
  label: b.demoLabel,
  url: `/demo-receipts/${b.fileName}`,
}));

export async function loadDemoDataset(
  fetchImpl?: FetchLike
): Promise<AppDatabaseState> {
  const initialState = await db.readState();
  const reportingCurrency = initialState.settings.reporting_currency;
  const demoDir = path.join(process.cwd(), "public", "demo-receipts");

  const builtReceipts: Receipt[] = [];
  const newRateRecords = [...initialState.exchange_rates];

  for (let i = 0; i < DEMO_BLUEPRINTS.length; i++) {
    const bp = DEMO_BLUEPRINTS[i];
    const fullPath = path.join(demoDir, bp.fileName);
    const buffer = await fs.readFile(fullPath);
    const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const receiptId = crypto.randomUUID();
    const now = new Date(Date.now() - (DEMO_BLUEPRINTS.length - i) * 60_000).toISOString();

    const fx = await convertReceiptAmount(
      {
        original_amount: bp.extracted.total_amount,
        original_currency: bp.extracted.currency,
        receipt_date: bp.extracted.receipt_date,
      },
      reportingCurrency,
      newRateRecords,
      fetchImpl
    );

    if (fx.newCacheRecord) {
      newRateRecords.push(fx.newCacheRecord);
    }

    const lineItems: ReceiptLineItem[] = bp.extracted.line_items.map((li, idx) => ({
      id: crypto.randomUUID(),
      receipt_id: receiptId,
      description: li.description,
      quantity: li.quantity ?? null,
      unit_price: li.unit_price ?? null,
      total_price: li.total_price ?? null,
      sort_order: idx,
    }));

    const receipt: Receipt = {
      id: receiptId,
      user_id: null,
      file_name: bp.fileName,
      file_mime_type: bp.mimeType,
      file_size: buffer.length,
      file_hash: fileHash,
      file_path: `public:demo-receipts/${bp.fileName}`,
      merchant_name: bp.extracted.merchant_name,
      merchant_address: bp.extracted.merchant_address,
      receipt_date: bp.extracted.receipt_date,
      receipt_time: bp.extracted.receipt_time,
      invoice_number: bp.extracted.invoice_number,
      payment_method: bp.extracted.payment_method,
      original_amount: bp.extracted.total_amount,
      original_currency: bp.extracted.currency,
      subtotal: bp.extracted.subtotal,
      tax_amount: bp.extracted.tax_amount,
      converted_amount: fx.converted_amount,
      reporting_currency: fx.reporting_currency,
      exchange_rate: fx.exchange_rate,
      applied_rate_date: fx.applied_rate_date,
      exchange_rate_source: fx.exchange_rate_source,
      conversion_status: fx.conversion_status,
      category: bp.extracted.category,
      detected_language: bp.extracted.detected_language,
      image_quality: bp.extracted.image_quality,
      processing_status: "extracted",
      verification_status:
        bp.fileName.startsWith("01-") || bp.fileName.startsWith("02-") || bp.fileName.startsWith("03-") || bp.fileName.startsWith("04-")
          ? "verified"
          : "unverified",
      is_demo: true,
      demo_label: bp.demoLabel,
      duplicate_status: "none",
      duplicate_of_receipt_id: null,
      duplicate_confidence: null,
      extraction_confidence: computeTransparentConfidence(
        {
          merchant_name: bp.extracted.merchant_name,
          receipt_date: bp.extracted.receipt_date,
          original_amount: bp.extracted.total_amount,
          original_currency: bp.extracted.currency,
          subtotal: bp.extracted.subtotal,
          tax_amount: bp.extracted.tax_amount,
          category: bp.extracted.category,
          image_quality: bp.extracted.image_quality,
          line_items: lineItems,
        },
        bp.extracted.field_readability
      ),
      warnings: [],
      notes: "Loaded as a labeled demonstration fixture. Upload real files in Upload Receipts for live Groq AI multimodal extraction.",
      error_message: null,
      line_items: lineItems,
      created_at: now,
      updated_at: now,
    };

    const val = validateReceiptRecord(receipt, builtReceipts, bp.extracted.warnings);
    receipt.warnings = val.warnings;
    receipt.duplicate_status = val.duplicate.duplicate_status;
    receipt.duplicate_of_receipt_id = val.duplicate.duplicate_of_receipt_id;
    receipt.duplicate_confidence = val.duplicate.duplicate_confidence;
    receipt.verification_status = val.verification_status;
    receipt.processing_status = val.processing_status;

    builtReceipts.push(receipt);
  }

  return db.mutateState((state) => {
    // Remove previous demo records & replace cleanly
    const nonDemoReceipts = state.receipts.filter((r) => !r.is_demo);
    const nonDemoIds = new Set(nonDemoReceipts.map((r) => r.id));

    state.receipts = [...builtReceipts.reverse(), ...nonDemoReceipts];
    state.exchange_rates = newRateRecords;

    // Preserve splits for non-demo receipts and add a demo split on Berlin Hotel
    state.expense_splits = state.expense_splits.filter((s) => nonDemoIds.has(s.receipt_id));
    const berlinReceipt = builtReceipts.find((r) => r.file_name.startsWith("03-"));
    if (berlinReceipt && state.team_members.length >= 2) {
      const splitTotal = berlinReceipt.converted_amount ?? berlinReceipt.original_amount ?? 148;
      const splitCur =
        berlinReceipt.converted_amount !== null
          ? berlinReceipt.reporting_currency
          : berlinReceipt.original_currency || "EUR";
      const payer = state.team_members[0];
      const members = state.team_members.slice(0, 3).map((m) => ({
        member_id: m.id,
        member_name: m.name,
      }));
      state.expense_splits.push({
        id: crypto.randomUUID(),
        receipt_id: berlinReceipt.id,
        paid_by_member_id: payer.id,
        split_mode: "equal",
        total_amount: splitTotal,
        currency: splitCur,
        shares: buildEqualSplitShares(splitTotal, splitCur, members, payer.id),
        updated_at: new Date().toISOString(),
      });
    }

    state.policy_violations = evaluatePolicies(state);
    state.audit_logs.unshift({
      id: crypto.randomUUID(),
      receipt_id: null,
      actor: "Demo Fixture Loader",
      action: "demo_dataset_loaded",
      field_name: null,
      old_value: null,
      new_value: `${builtReceipts.length} labeled demo receipts`,
      reason: "Loaded precomputed demo fixtures with live Frankfurter historical FX conversion.",
      created_at: new Date().toISOString(),
    });

    return state;
  });
}

export async function clearAllReceipts(onlyDemo = false): Promise<AppDatabaseState> {
  const snapshot = await db.readState();
  const toDelete = onlyDemo
    ? snapshot.receipts.filter((r) => r.is_demo)
    : snapshot.receipts;

  for (const r of toDelete) {
    await db.deleteUploadedFile(r.file_path);
  }

  return db.mutateState((state) => {
    const deleteIds = new Set(toDelete.map((r) => r.id));
    state.receipts = state.receipts.filter((r) => !deleteIds.has(r.id));
    state.expense_splits = state.expense_splits.filter(
      (s) => !deleteIds.has(s.receipt_id)
    );
    state.policy_violations = evaluatePolicies(state);
    state.audit_logs.unshift({
      id: crypto.randomUUID(),
      receipt_id: null,
      actor: state.settings.user_name || "User",
      action: onlyDemo ? "demo_dataset_cleared" : "all_receipts_cleared",
      field_name: null,
      old_value: `${toDelete.length} receipt(s)`,
      new_value: "0",
      reason: null,
      created_at: new Date().toISOString(),
    });
    return state;
  });
}
