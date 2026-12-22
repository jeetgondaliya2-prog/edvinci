import { z } from "zod";

export const REPORTING_CURRENCIES = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "AUD",
  "CAD",
  "CHF",
  "SGD",
] as const;

export type ReportingCurrency = (typeof REPORTING_CURRENCIES)[number] | string;

export const EXPENSE_CATEGORIES = [
  "Meals & Dining",
  "Travel & Transport",
  "Accommodation",
  "Software & SaaS",
  "Office Supplies",
  "Utilities & Telecom",
  "Equipment & Hardware",
  "Professional Services",
  "Healthcare & Pharmacy",
  "Other",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number] | string;

export type ProcessingStatus =
  | "uploaded"
  | "processing"
  | "extracted"
  | "needs_review"
  | "verified"
  | "failed";

export type VerificationStatus =
  | "unverified"
  | "needs_review"
  | "verified"
  | "flagged";

export type DuplicateStatus =
  | "none"
  | "exact_duplicate"
  | "likely_duplicate"
  | "resolved_not_duplicate";

export type ConversionStatus =
  | "converted"
  | "pending"
  | "unsupported"
  | "missing_inputs"
  | "same_currency";

export type ImageQuality =
  | "clear"
  | "blurry"
  | "cropped"
  | "unreadable"
  | "unknown";

export type WarningSeverity = "critical" | "needs_review" | "possible";

export interface ValidationWarning {
  id: string;
  code: string;
  severity: WarningSeverity;
  field?: string;
  message: string;
  detail: string;
  resolved: boolean;
  resolved_at?: string | null;
  resolution_note?: string | null;
}

export interface FieldConfidenceDetail {
  score: number; // 0-100 deterministic reliability score
  tier: "high" | "medium" | "low";
  reasons: string[];
}

export interface ExtractionConfidenceMetadata {
  overall: number;
  merchant_name: number;
  receipt_date: number;
  total_amount: number;
  currency: number;
  tax_amount: number;
  category: number;
  methodology: string;
  field_details: Record<string, FieldConfidenceDetail>;
}

export interface ReceiptLineItem {
  id: string;
  receipt_id: string;
  description: string;
  quantity: number | null;
  unit_price: number | null;
  total_price: number | null;
  sort_order: number;
}

export interface Receipt {
  id: string;
  user_id: string | null;
  file_name: string;
  file_mime_type: string;
  file_size: number;
  file_hash: string;
  file_path: string;
  merchant_name: string | null;
  merchant_address: string | null;
  receipt_date: string | null; // YYYY-MM-DD
  receipt_time: string | null;
  invoice_number: string | null;
  payment_method: string | null;
  original_amount: number | null;
  original_currency: string | null;
  subtotal: number | null;
  tax_amount: number | null;
  converted_amount: number | null;
  reporting_currency: string;
  exchange_rate: number | null;
  applied_rate_date: string | null;
  exchange_rate_source: string | null;
  conversion_status: ConversionStatus;
  category: string | null;
  detected_language: string | null;
  image_quality: ImageQuality;
  processing_status: ProcessingStatus;
  verification_status: VerificationStatus;
  is_demo: boolean;
  demo_label: string | null;
  duplicate_status: DuplicateStatus;
  duplicate_of_receipt_id: string | null;
  duplicate_confidence: number | null;
  extraction_confidence: ExtractionConfidenceMetadata;
  warnings: ValidationWarning[];
  notes: string | null;
  error_message: string | null;
  line_items: ReceiptLineItem[];
  created_at: string;
  updated_at: string;
}

export interface ExchangeRateRecord {
  id: string;
  base_currency: string;
  target_currency: string;
  requested_date: string;
  applied_rate_date: string;
  rate: number;
  source: string;
  fetched_at: string;
}

export type PolicyType =
  | "category_limit"
  | "restricted_category"
  | "daily_limit"
  | "monthly_limit"
  | "custom_limit";

export interface ExpensePolicy {
  id: string;
  name: string;
  description: string | null;
  policy_type: PolicyType;
  category: string | null;
  max_amount: number;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PolicyViolation {
  id: string;
  receipt_id: string;
  policy_id: string;
  policy_name: string;
  receipt_merchant: string;
  receipt_amount: number;
  allowed_amount: number;
  excess_amount: number;
  currency: string;
  reason: string;
  status: "open" | "acknowledged" | "waived";
  created_at: string;
}

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  department: string;
  avatar_color: string;
  created_at: string;
}

export interface SplitShare {
  member_id: string;
  member_name: string;
  amount: number;
  percentage: number;
  is_settled: boolean;
}

export interface ExpenseSplit {
  id: string;
  receipt_id: string;
  paid_by_member_id: string | null;
  split_mode: "equal" | "custom";
  total_amount: number;
  currency: string;
  shares: SplitShare[];
  updated_at: string;
}

export interface AuditLog {
  id: string;
  receipt_id: string | null;
  actor: string;
  action: string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  created_at: string;
}

export interface WorkspaceSettings {
  company_name: string;
  report_title_prefix: string;
  reporting_currency: string;
  user_name: string;
  user_email: string;
}

export interface AppDatabaseState {
  settings: WorkspaceSettings;
  receipts: Receipt[];
  exchange_rates: ExchangeRateRecord[];
  policies: ExpensePolicy[];
  policy_violations: PolicyViolation[];
  team_members: TeamMember[];
  expense_splits: ExpenseSplit[];
  audit_logs: AuditLog[];
}

// Strict Zod schema for Groq multimodal receipt extraction response
export const AiLineItemSchema = z.object({
  description: z.string().trim().min(1).max(300),
  quantity: z.number().finite().nonnegative().nullable(),
  unit_price: z.number().finite().nonnegative().nullable(),
  total_price: z.number().finite().nonnegative().nullable(),
});

export const AiExtractionSchema = z.object({
  merchant_name: z.string().trim().max(200).nullable(),
  receipt_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .catch(null),
  receipt_time: z.string().trim().max(32).nullable(),
  total_amount: z.number().finite().nonnegative().nullable(),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .catch(null),
  tax_amount: z.number().finite().nonnegative().nullable(),
  subtotal: z.number().finite().nonnegative().nullable(),
  category: z.string().trim().max(80).nullable(),
  payment_method: z.string().trim().max(80).nullable(),
  invoice_number: z.string().trim().max(120).nullable(),
  merchant_address: z.string().trim().max(300).nullable(),
  detected_language: z.string().trim().max(60).nullable(),
  image_quality: z
    .enum(["clear", "blurry", "cropped", "unreadable", "unknown"])
    .default("unknown"),
  legibility_notes: z.string().trim().max(400).nullable(),
  line_items: z.array(AiLineItemSchema).max(200).default([]),
  warnings: z.array(z.string().trim().max(300)).max(20).default([]),
  field_readability: z
    .object({
      merchant_name: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
      receipt_date: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
      total_amount: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
      currency: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
      tax_amount: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
      category: z.enum(["clear", "partial", "unreadable", "missing"]).default("missing"),
    })
    .default({
      merchant_name: "missing",
      receipt_date: "missing",
      total_amount: "missing",
      currency: "missing",
      tax_amount: "missing",
      category: "missing",
    }),
});

export type AiExtractionOutput = z.infer<typeof AiExtractionSchema>;

export const ReceiptUpdateInputSchema = z.object({
  merchant_name: z.string().trim().max(200).nullable().optional(),
  merchant_address: z.string().trim().max(300).nullable().optional(),
  receipt_date: z
    .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()])
    .optional(),
  receipt_time: z.string().trim().max(32).nullable().optional(),
  invoice_number: z.string().trim().max(120).nullable().optional(),
  payment_method: z.string().trim().max(80).nullable().optional(),
  original_amount: z.number().finite().nonnegative().nullable().optional(),
  original_currency: z
    .union([z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/), z.literal(""), z.null()])
    .optional(),
  subtotal: z.number().finite().nonnegative().nullable().optional(),
  tax_amount: z.number().finite().nonnegative().nullable().optional(),
  category: z.string().trim().max(80).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  verification_status: z
    .enum(["unverified", "needs_review", "verified", "flagged"])
    .optional(),
  resolve_review_warnings: z.boolean().optional(),
  duplicate_status: z
    .enum(["none", "exact_duplicate", "likely_duplicate", "resolved_not_duplicate"])
    .optional(),
  resolve_warning_ids: z.array(z.string()).optional(),
  resolution_note: z.string().trim().max(400).optional(),
  line_items: z
    .array(
      z.object({
        id: z.string().optional(),
        description: z.string().trim().min(1).max(300),
        quantity: z.number().finite().nonnegative().nullable(),
        unit_price: z.number().finite().nonnegative().nullable(),
        total_price: z.number().finite().nonnegative().nullable(),
      })
    )
    .optional(),
});

export const ManualReceiptInputSchema = z.object({
  merchant_name: z.string().trim().min(1, "Merchant name is required").max(200),
  receipt_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format"),
  original_amount: z.number().finite().positive("Amount must be greater than 0"),
  original_currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter ISO currency code"),
  category: z.string().trim().min(1).max(80).default("Other"),
  tax_amount: z.number().finite().nonnegative().nullable().optional(),
  subtotal: z.number().finite().nonnegative().nullable().optional(),
  payment_method: z.string().trim().max(80).nullable().optional(),
  invoice_number: z.string().trim().max(120).nullable().optional(),
  merchant_address: z.string().trim().max(300).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  verify_immediately: z.boolean().default(true),
});
