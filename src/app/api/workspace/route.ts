import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getIntegrationStatus } from "@/lib/db/config";
import { computeAnalytics } from "@/lib/analytics/engine";
import { changeReportingCurrency } from "@/lib/receipts/pipeline";
import { computeSettlementSummary } from "@/lib/splitting/engine";
import { DEMO_RECEIPT_DOWNLOADS } from "@/lib/demo/fixtures";

export async function GET() {
  try {
    const state = await db.readState();
    const integrationStatus = getIntegrationStatus();
    const analytics = computeAnalytics(state);
    const settlements = computeSettlementSummary(
      state.expense_splits,
      state.team_members,
      state.settings.reporting_currency
    );

    return NextResponse.json({
      settings: state.settings,
      integrationStatus,
      analytics,
      receipts: state.receipts,
      policies: state.policies,
      policy_violations: state.policy_violations,
      team_members: state.team_members,
      expense_splits: state.expense_splits,
      settlements,
      audit_logs: state.audit_logs.slice(0, 100),
      exchange_rates: state.exchange_rates,
      demoFiles: DEMO_RECEIPT_DOWNLOADS,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to load workspace data.",
      },
      { status: 500 }
    );
  }
}

const WorkspaceUpdateSchema = z.object({
  company_name: z.string().trim().min(1).max(120).optional(),
  report_title_prefix: z.string().trim().min(1).max(120).optional(),
  reporting_currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  user_name: z.string().trim().min(1).max(100).optional(),
  user_email: z.string().trim().email().max(150).optional(),
});

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = WorkspaceUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((i) => i.message).join("; ") },
        { status: 400 }
      );
    }

    const patch = parsed.data;
    const current = await db.readState();

    if (
      patch.reporting_currency &&
      patch.reporting_currency !== current.settings.reporting_currency
    ) {
      await changeReportingCurrency(patch.reporting_currency);
    }

    const updated = await db.mutateState((state) => {
      if (patch.company_name) state.settings.company_name = patch.company_name;
      if (patch.report_title_prefix)
        state.settings.report_title_prefix = patch.report_title_prefix;
      if (patch.user_name) state.settings.user_name = patch.user_name;
      if (patch.user_email) state.settings.user_email = patch.user_email;
      return state;
    });

    return NextResponse.json({
      settings: updated.settings,
      analytics: computeAnalytics(updated),
      receipts: updated.receipts,
      policy_violations: updated.policy_violations,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to update workspace settings.",
      },
      { status: 500 }
    );
  }
}
