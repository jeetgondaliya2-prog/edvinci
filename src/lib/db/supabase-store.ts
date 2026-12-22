import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AppDatabaseState,
  AuditLog,
  ExchangeRateRecord,
  ExpensePolicy,
  ExpenseSplit,
  PolicyViolation,
  Receipt,
  ReceiptLineItem,
  TeamMember,
  WorkspaceSettings,
} from "@/lib/types";
import { localStore } from "@/lib/db/local-store";

const WORKSPACE_USER_EMAIL = "workspace@receiptiq.dev";

function getSupabaseClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !key) {
    throw new Error(
      "Supabase credentials missing. Configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
    );
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getBucketName(): string {
  return process.env.SUPABASE_STORAGE_BUCKET?.trim() || "receipt-files";
}

function mapReceiptRow(
  row: Record<string, unknown>,
  lineItems: ReceiptLineItem[]
): Receipt {
  return {
    id: String(row.id),
    user_id: row.user_id ? String(row.user_id) : null,
    file_name: String(row.file_name),
    file_mime_type: String(row.file_mime_type),
    file_size: Number(row.file_size ?? 0),
    file_hash: String(row.file_hash ?? ""),
    file_path: String(row.file_path ?? ""),
    merchant_name: row.merchant_name ? String(row.merchant_name) : null,
    merchant_address: row.merchant_address ? String(row.merchant_address) : null,
    receipt_date: row.receipt_date ? String(row.receipt_date).slice(0, 10) : null,
    receipt_time: row.receipt_time ? String(row.receipt_time) : null,
    invoice_number: row.invoice_number ? String(row.invoice_number) : null,
    payment_method: row.payment_method ? String(row.payment_method) : null,
    original_amount:
      row.original_amount !== null && row.original_amount !== undefined
        ? Number(row.original_amount)
        : null,
    original_currency: row.original_currency ? String(row.original_currency).trim() : null,
    subtotal:
      row.subtotal !== null && row.subtotal !== undefined ? Number(row.subtotal) : null,
    tax_amount:
      row.tax_amount !== null && row.tax_amount !== undefined
        ? Number(row.tax_amount)
        : null,
    converted_amount:
      row.converted_amount !== null && row.converted_amount !== undefined
        ? Number(row.converted_amount)
        : null,
    reporting_currency: String(row.reporting_currency ?? "INR").trim(),
    exchange_rate:
      row.exchange_rate !== null && row.exchange_rate !== undefined
        ? Number(row.exchange_rate)
        : null,
    applied_rate_date: row.applied_rate_date
      ? String(row.applied_rate_date).slice(0, 10)
      : null,
    exchange_rate_source: row.exchange_rate_source
      ? String(row.exchange_rate_source)
      : null,
    conversion_status:
      (row.conversion_status as Receipt["conversion_status"]) ?? "pending",
    category: row.category ? String(row.category) : null,
    detected_language: row.detected_language ? String(row.detected_language) : null,
    image_quality: (row.image_quality as Receipt["image_quality"]) ?? "unknown",
    processing_status:
      (row.processing_status as Receipt["processing_status"]) ?? "uploaded",
    verification_status:
      (row.verification_status as Receipt["verification_status"]) ?? "unverified",
    is_demo: Boolean(row.is_demo),
    demo_label: row.demo_label ? String(row.demo_label) : null,
    duplicate_status:
      (row.duplicate_status as Receipt["duplicate_status"]) ?? "none",
    duplicate_of_receipt_id: row.duplicate_of_receipt_id
      ? String(row.duplicate_of_receipt_id)
      : null,
    duplicate_confidence:
      row.duplicate_confidence !== null && row.duplicate_confidence !== undefined
        ? Number(row.duplicate_confidence)
        : null,
    extraction_confidence:
      (row.extraction_confidence as Receipt["extraction_confidence"]) ?? {
        overall: 0,
        merchant_name: 0,
        receipt_date: 0,
        total_amount: 0,
        currency: 0,
        tax_amount: 0,
        category: 0,
        methodology: "Deterministic validation & legibility scoring",
        field_details: {},
      },
    warnings: Array.isArray(row.warnings)
      ? (row.warnings as Receipt["warnings"])
      : [],
    notes: row.notes ? String(row.notes) : null,
    error_message: row.error_message ? String(row.error_message) : null,
    line_items: lineItems,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export const supabaseStore = {
  async readState(): Promise<AppDatabaseState> {
    const supabase = getSupabaseClient();
    const [
      usersRes,
      receiptsRes,
      lineItemsRes,
      ratesRes,
      policiesRes,
      violationsRes,
      membersRes,
      splitsRes,
      logsRes,
    ] = await Promise.all([
      supabase.from("users").select("*").eq("email", WORKSPACE_USER_EMAIL).maybeSingle(),
      supabase.from("receipts").select("*").order("created_at", { ascending: false }),
      supabase.from("receipt_line_items").select("*").order("sort_order", { ascending: true }),
      supabase.from("exchange_rates").select("*"),
      supabase.from("expense_policies").select("*").order("created_at", { ascending: true }),
      supabase.from("policy_violations").select("*").order("created_at", { ascending: false }),
      supabase.from("team_members").select("*").order("created_at", { ascending: true }),
      supabase.from("expense_splits").select("*"),
      supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(500),
    ]);

    const firstError =
      usersRes.error ||
      receiptsRes.error ||
      lineItemsRes.error ||
      ratesRes.error ||
      policiesRes.error ||
      violationsRes.error ||
      membersRes.error ||
      splitsRes.error ||
      logsRes.error;

    if (firstError) {
      throw new Error(`Supabase read error: ${firstError.message}`);
    }

    const lineItemMap = new Map<string, ReceiptLineItem[]>();
    for (const item of lineItemsRes.data ?? []) {
      const rid = String(item.receipt_id);
      const list = lineItemMap.get(rid) ?? [];
      list.push({
        id: String(item.id),
        receipt_id: rid,
        description: String(item.description),
        quantity: item.quantity !== null ? Number(item.quantity) : null,
        unit_price: item.unit_price !== null ? Number(item.unit_price) : null,
        total_price: item.total_price !== null ? Number(item.total_price) : null,
        sort_order: Number(item.sort_order ?? 0),
      });
      lineItemMap.set(rid, list);
    }

    const settings: WorkspaceSettings = usersRes.data
      ? {
          company_name: String(usersRes.data.company_name ?? "ReceiptIQ Workspace"),
          report_title_prefix: String(
            usersRes.data.report_title_prefix ?? "Expense Intelligence Report"
          ),
          reporting_currency: String(usersRes.data.default_reporting_currency ?? "INR").trim(),
          user_name: String(usersRes.data.full_name ?? "Finance Admin"),
          user_email: String(usersRes.data.email ?? WORKSPACE_USER_EMAIL),
        }
      : {
          company_name: "ReceiptIQ Workspace",
          report_title_prefix: "Expense Intelligence Report",
          reporting_currency: "INR",
          user_name: "Finance Admin",
          user_email: WORKSPACE_USER_EMAIL,
        };

    const receipts = (receiptsRes.data ?? []).map((row) =>
      mapReceiptRow(row, lineItemMap.get(String(row.id)) ?? [])
    );

    const exchange_rates: ExchangeRateRecord[] = (ratesRes.data ?? []).map((r) => ({
      id: String(r.id),
      base_currency: String(r.base_currency).trim(),
      target_currency: String(r.target_currency).trim(),
      requested_date: String(r.requested_date).slice(0, 10),
      applied_rate_date: String(r.applied_rate_date).slice(0, 10),
      rate: Number(r.rate),
      source: String(r.source),
      fetched_at: String(r.fetched_at),
    }));

    const nowIso = new Date().toISOString();
    const policies: ExpensePolicy[] =
      (policiesRes.data ?? []).length > 0
        ? (policiesRes.data ?? []).map((p) => ({
            id: String(p.id),
            name: String(p.name),
            description: p.description ? String(p.description) : null,
            policy_type: p.policy_type as ExpensePolicy["policy_type"],
            category: p.category ? String(p.category) : null,
            max_amount: Number(p.max_amount),
            currency: String(p.currency).trim(),
            is_active: Boolean(p.is_active),
            created_at: String(p.created_at),
            updated_at: String(p.updated_at),
          }))
        : [
            {
              id: "00000000-0000-4000-8000-000000000101",
              name: "Meals & Dining Cap",
              description: "Maximum per-receipt meal expense limit before policy escalation.",
              policy_type: "category_limit",
              category: "Meals & Dining",
              max_amount: 1500,
              currency: "INR",
              is_active: true,
              created_at: nowIso,
              updated_at: nowIso,
            },
            {
              id: "00000000-0000-4000-8000-000000000102",
              name: "Accommodation Cap",
              description: "Maximum per-receipt hotel stay limit.",
              policy_type: "category_limit",
              category: "Accommodation",
              max_amount: 12000,
              currency: "INR",
              is_active: true,
              created_at: nowIso,
              updated_at: nowIso,
            },
            {
              id: "00000000-0000-4000-8000-000000000103",
              name: "Travel & Transport Cap",
              description: "Maximum single travel booking before manager approval.",
              policy_type: "category_limit",
              category: "Travel & Transport",
              max_amount: 25000,
              currency: "INR",
              is_active: true,
              created_at: nowIso,
              updated_at: nowIso,
            },
          ];

    const policy_violations: PolicyViolation[] = (violationsRes.data ?? []).map((v) => ({
      id: String(v.id),
      receipt_id: String(v.receipt_id),
      policy_id: String(v.policy_id),
      policy_name: String(v.policy_name),
      receipt_merchant: String(v.receipt_merchant),
      receipt_amount: Number(v.receipt_amount),
      allowed_amount: Number(v.allowed_amount),
      excess_amount: Number(v.excess_amount),
      currency: String(v.currency).trim(),
      reason: String(v.reason),
      status: v.status as PolicyViolation["status"],
      created_at: String(v.created_at),
    }));

    const team_members: TeamMember[] =
      (membersRes.data ?? []).length > 0
        ? (membersRes.data ?? []).map((m) => ({
            id: String(m.id),
            name: String(m.name),
            email: String(m.email),
            role: String(m.role),
            department: String(m.department),
            avatar_color: String(m.avatar_color),
            created_at: String(m.created_at),
          }))
        : [
            {
              id: "00000000-0000-4000-8000-000000000201",
              name: "Aarav Mehta",
              email: "aarav@receiptiq.dev",
              role: "Engineering Lead",
              department: "Product",
              avatar_color: "#2563EB",
              created_at: nowIso,
            },
            {
              id: "00000000-0000-4000-8000-000000000202",
              name: "Maya Lin",
              email: "maya@receiptiq.dev",
              role: "Operations",
              department: "Finance",
              avatar_color: "#0EA5E9",
              created_at: nowIso,
            },
            {
              id: "00000000-0000-4000-8000-000000000203",
              name: "Elena Rostova",
              email: "elena@receiptiq.dev",
              role: "Design Lead",
              department: "Design",
              avatar_color: "#10B981",
              created_at: nowIso,
            },
          ];

    const expense_splits: ExpenseSplit[] = (splitsRes.data ?? []).map((s) => ({
      id: String(s.id),
      receipt_id: String(s.receipt_id),
      paid_by_member_id: s.paid_by_member_id ? String(s.paid_by_member_id) : null,
      split_mode: s.split_mode as ExpenseSplit["split_mode"],
      total_amount: Number(s.total_amount),
      currency: String(s.currency).trim(),
      shares: Array.isArray(s.shares) ? (s.shares as ExpenseSplit["shares"]) : [],
      updated_at: String(s.updated_at),
    }));

    const audit_logs: AuditLog[] = (logsRes.data ?? []).map((l) => ({
      id: String(l.id),
      receipt_id: l.receipt_id ? String(l.receipt_id) : null,
      actor: String(l.actor),
      action: String(l.action),
      field_name: l.field_name ? String(l.field_name) : null,
      old_value: l.old_value ? String(l.old_value) : null,
      new_value: l.new_value ? String(l.new_value) : null,
      reason: l.reason ? String(l.reason) : null,
      created_at: String(l.created_at),
    }));

    return {
      settings,
      receipts,
      exchange_rates,
      policies,
      policy_violations,
      team_members,
      expense_splits,
      audit_logs,
    };
  },

  async syncState(next: AppDatabaseState, prev: AppDatabaseState): Promise<void> {
    const supabase = getSupabaseClient();

    // Sync workspace settings in users row
    const { error: userErr } = await supabase.from("users").upsert(
      {
        email: WORKSPACE_USER_EMAIL,
        full_name: next.settings.user_name,
        company_name: next.settings.company_name,
        report_title_prefix: next.settings.report_title_prefix,
        default_reporting_currency: next.settings.reporting_currency,
      },
      { onConflict: "email" }
    );
    if (userErr) throw new Error(`Supabase user sync error: ${userErr.message}`);

    // Receipts diff
    const nextReceiptIds = new Set(next.receipts.map((r) => r.id));
    const removedReceiptIds = prev.receipts
      .filter((r) => !nextReceiptIds.has(r.id))
      .map((r) => r.id);
    if (removedReceiptIds.length > 0) {
      const { error: delErr } = await supabase
        .from("receipts")
        .delete()
        .in("id", removedReceiptIds);
      if (delErr) throw new Error(`Supabase receipt delete error: ${delErr.message}`);
    }

    if (next.receipts.length > 0) {
      const receiptRows = next.receipts.map((r) => ({
        id: r.id,
        user_id: r.user_id,
        file_name: r.file_name,
        file_mime_type: r.file_mime_type,
        file_size: r.file_size,
        file_hash: r.file_hash,
        file_path: r.file_path,
        merchant_name: r.merchant_name,
        merchant_address: r.merchant_address,
        receipt_date: r.receipt_date,
        receipt_time: r.receipt_time,
        invoice_number: r.invoice_number,
        payment_method: r.payment_method,
        original_amount: r.original_amount,
        original_currency: r.original_currency,
        subtotal: r.subtotal,
        tax_amount: r.tax_amount,
        converted_amount: r.converted_amount,
        reporting_currency: r.reporting_currency,
        exchange_rate: r.exchange_rate,
        applied_rate_date: r.applied_rate_date,
        exchange_rate_source: r.exchange_rate_source,
        conversion_status: r.conversion_status,
        category: r.category,
        detected_language: r.detected_language,
        image_quality: r.image_quality,
        processing_status: r.processing_status,
        verification_status: r.verification_status,
        is_demo: r.is_demo,
        demo_label: r.demo_label,
        duplicate_status: r.duplicate_status,
        duplicate_of_receipt_id: r.duplicate_of_receipt_id,
        duplicate_confidence: r.duplicate_confidence,
        extraction_confidence: r.extraction_confidence,
        warnings: r.warnings,
        notes: r.notes,
        error_message: r.error_message,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
      const { error } = await supabase
        .from("receipts")
        .upsert(receiptRows, { onConflict: "id" });
      if (error) throw new Error(`Supabase receipt sync error: ${error.message}`);

      // Sync line items ONLY for receipts whose line items changed or were added
      const prevLineMap = new Map(
        prev.receipts.map((r) => [r.id, JSON.stringify(r.line_items)])
      );
      for (const r of next.receipts) {
        if (prevLineMap.get(r.id) === JSON.stringify(r.line_items)) continue;
        const { error: delLiErr } = await supabase
          .from("receipt_line_items")
          .delete()
          .eq("receipt_id", r.id);
        if (delLiErr) throw new Error(`Supabase line items delete error: ${delLiErr.message}`);
        if (r.line_items.length > 0) {
          const { error: insLiErr } = await supabase
            .from("receipt_line_items")
            .insert(
              r.line_items.map((li, idx) => ({
                id: li.id,
                receipt_id: r.id,
                description: li.description,
                quantity: li.quantity,
                unit_price: li.unit_price,
                total_price: li.total_price,
                sort_order: idx,
              }))
            );
          if (insLiErr) throw new Error(`Supabase line items insert error: ${insLiErr.message}`);
        }
      }
    }

    // Exchange rates upsert
    if (next.exchange_rates.length > 0) {
      const { error: fxErr } = await supabase.from("exchange_rates").upsert(
        next.exchange_rates.map((er) => ({
          id: er.id,
          base_currency: er.base_currency,
          target_currency: er.target_currency,
          requested_date: er.requested_date,
          applied_rate_date: er.applied_rate_date,
          rate: er.rate,
          source: er.source,
          fetched_at: er.fetched_at,
        })),
        { onConflict: "base_currency,target_currency,requested_date" }
      );
      if (fxErr) throw new Error(`Supabase FX cache sync error: ${fxErr.message}`);
    }

    // Policies diff
    const nextPolicyIds = new Set(next.policies.map((p) => p.id));
    const removedPolicyIds = prev.policies
      .filter((p) => !nextPolicyIds.has(p.id))
      .map((p) => p.id);
    if (removedPolicyIds.length > 0) {
      const { error: delPolErr } = await supabase
        .from("expense_policies")
        .delete()
        .in("id", removedPolicyIds);
      if (delPolErr) throw new Error(`Supabase policy delete error: ${delPolErr.message}`);
    }
    if (next.policies.length > 0) {
      const { error: polErr } = await supabase
        .from("expense_policies")
        .upsert(next.policies, { onConflict: "id" });
      if (polErr) throw new Error(`Supabase policy sync error: ${polErr.message}`);
    }

    // Policy violations replace
    const { error: delViolErr } = await supabase
      .from("policy_violations")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (delViolErr) throw new Error(`Supabase violations clear error: ${delViolErr.message}`);
    if (next.policy_violations.length > 0) {
      const { error: insViolErr } = await supabase
        .from("policy_violations")
        .insert(next.policy_violations);
      if (insViolErr) throw new Error(`Supabase violations insert error: ${insViolErr.message}`);
    }

    // Team members diff
    const nextMemberIds = new Set(next.team_members.map((m) => m.id));
    const removedMemberIds = prev.team_members
      .filter((m) => !nextMemberIds.has(m.id))
      .map((m) => m.id);
    if (removedMemberIds.length > 0) {
      const { error: delMemErr } = await supabase
        .from("team_members")
        .delete()
        .in("id", removedMemberIds);
      if (delMemErr) throw new Error(`Supabase member delete error: ${delMemErr.message}`);
    }
    if (next.team_members.length > 0) {
      const { error: memErr } = await supabase
        .from("team_members")
        .upsert(next.team_members, { onConflict: "id" });
      if (memErr) throw new Error(`Supabase member sync error: ${memErr.message}`);
    }

    // Expense splits
    const nextSplitIds = new Set(next.expense_splits.map((s) => s.id));
    const removedSplitIds = prev.expense_splits
      .filter((s) => !nextSplitIds.has(s.id))
      .map((s) => s.id);
    if (removedSplitIds.length > 0) {
      const { error: delSpErr } = await supabase
        .from("expense_splits")
        .delete()
        .in("id", removedSplitIds);
      if (delSpErr) throw new Error(`Supabase split delete error: ${delSpErr.message}`);
    }
    if (next.expense_splits.length > 0) {
      const { error: spErr } = await supabase
        .from("expense_splits")
        .upsert(next.expense_splits, { onConflict: "id" });
      if (spErr) throw new Error(`Supabase split sync error: ${spErr.message}`);
    }

    // Audit logs append new entries
    const prevLogIds = new Set(prev.audit_logs.map((l) => l.id));
    const newLogs = next.audit_logs.filter((l) => !prevLogIds.has(l.id));
    if (newLogs.length > 0) {
      const { error: logErr } = await supabase.from("audit_logs").insert(newLogs);
      if (logErr) throw new Error(`Supabase audit log insert error: ${logErr.message}`);
    }
  },

  async saveUploadedFile(
    receiptId: string,
    fileName: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<string> {
    const supabase = getSupabaseClient();
    const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 100);
    const objectPath = `${receiptId}/${safe}`;
    const { error } = await supabase.storage
      .from(getBucketName())
      .upload(objectPath, buffer, { contentType: mimeType, upsert: true });
    if (error) {
      throw new Error(`Supabase storage upload failed: ${error.message}`);
    }
    return `supabase:${objectPath}`;
  },

  async readUploadedFile(filePath: string): Promise<Buffer | null> {
    if (filePath.startsWith("public:") || filePath.startsWith("local:")) {
      return localStore.readUploadedFile(filePath);
    }
    if (!filePath.startsWith("supabase:")) return null;
    const objectPath = filePath.slice("supabase:".length);
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.storage
      .from(getBucketName())
      .download(objectPath);
    if (error || !data) return null;
    return Buffer.from(await data.arrayBuffer());
  },

  async deleteUploadedFile(filePath: string): Promise<void> {
    if (!filePath.startsWith("supabase:")) return;
    const objectPath = filePath.slice("supabase:".length);
    const supabase = getSupabaseClient();
    await supabase.storage.from(getBucketName()).remove([objectPath]);
  },
};
