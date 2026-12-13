import Decimal from "decimal.js";
import type { AppDatabaseState, Receipt } from "@/lib/types";
import { roundMoney } from "@/lib/utils";

export interface ReceiptReference {
  id: string;
  merchant_name: string | null;
  receipt_date: string | null;
  original_amount: number | null;
  original_currency: string | null;
  converted_amount: number | null;
  reporting_currency: string;
  category: string | null;
  verification_status: string;
}

function toReference(r: Receipt): ReceiptReference {
  return {
    id: r.id,
    merchant_name: r.merchant_name,
    receipt_date: r.receipt_date,
    original_amount: r.original_amount,
    original_currency: r.original_currency,
    converted_amount: r.converted_amount,
    reporting_currency: r.reporting_currency,
    category: r.category,
    verification_status: r.verification_status,
  };
}

function getEffectiveAmount(r: Receipt): number {
  if (r.converted_amount !== null) return r.converted_amount;
  if (
    r.original_amount !== null &&
    r.original_currency === r.reporting_currency
  ) {
    return r.original_amount;
  }
  return 0;
}

function filterByDates(
  receipts: Receipt[],
  startDate?: string,
  endDate?: string
): Receipt[] {
  return receipts.filter((r) => {
    if (startDate && (!r.receipt_date || r.receipt_date < startDate)) return false;
    if (endDate && (!r.receipt_date || r.receipt_date > endDate)) return false;
    return true;
  });
}

export interface CopilotToolExecutionResult {
  data: unknown;
  references: ReceiptReference[];
}

export function executeCopilotTool(
  toolName: string,
  args: Record<string, unknown>,
  state: AppDatabaseState
): CopilotToolExecutionResult {
  const reportingCurrency = state.settings.reporting_currency;
  const allReceipts = state.receipts;

  switch (toolName) {
    case "get_total_expenses": {
      const startDate =
        typeof args.start_date === "string" ? args.start_date : undefined;
      const endDate = typeof args.end_date === "string" ? args.end_date : undefined;
      const status = typeof args.status === "string" ? args.status : undefined;

      let filtered = filterByDates(allReceipts, startDate, endDate);
      if (status) {
        filtered = filtered.filter((r) => r.verification_status === status);
      }

      const total = filtered
        .reduce((acc, r) => acc.plus(getEffectiveAmount(r)), new Decimal(0))
        .toNumber();

      const byMonthMap = new Map<string, { month: string; total: number; count: number }>();
      for (const r of filtered) {
        const monthKey = r.receipt_date ? r.receipt_date.slice(0, 7) : "Unknown";
        const cur = byMonthMap.get(monthKey) ?? { month: monthKey, total: 0, count: 0 };
        cur.total = roundMoney(
          new Decimal(cur.total).plus(getEffectiveAmount(r)).toNumber(),
          reportingCurrency
        );
        cur.count += 1;
        byMonthMap.set(monthKey, cur);
      }

      const pendingConversion = filtered.filter(
        (r) =>
          r.original_amount !== null &&
          r.converted_amount === null &&
          r.conversion_status !== "same_currency"
      ).length;

      return {
        data: {
          reporting_currency: reportingCurrency,
          receipt_count: filtered.length,
          total_amount: roundMoney(total, reportingCurrency),
          average_amount:
            filtered.length > 0
              ? roundMoney(total / filtered.length, reportingCurrency)
              : 0,
          pending_conversion_count: pendingConversion,
          monthly_breakdown: Array.from(byMonthMap.values()).sort((a, b) =>
            a.month.localeCompare(b.month)
          ),
        },
        references: filtered.map(toReference),
      };
    }

    case "get_expenses_by_category": {
      const startDate =
        typeof args.start_date === "string" ? args.start_date : undefined;
      const endDate = typeof args.end_date === "string" ? args.end_date : undefined;
      const categoryFilter =
        typeof args.category === "string" ? args.category.toLowerCase() : undefined;

      let filtered = filterByDates(allReceipts, startDate, endDate);
      if (categoryFilter) {
        filtered = filtered.filter((r) =>
          (r.category ?? "Uncategorized").toLowerCase().includes(categoryFilter)
        );
      }

      const grouped = new Map<
        string,
        { category: string; total: number; count: number }
      >();
      for (const r of filtered) {
        const cat = r.category || "Uncategorized";
        const cur = grouped.get(cat) ?? { category: cat, total: 0, count: 0 };
        cur.total = roundMoney(
          new Decimal(cur.total).plus(getEffectiveAmount(r)).toNumber(),
          reportingCurrency
        );
        cur.count += 1;
        grouped.set(cat, cur);
      }

      const categories = Array.from(grouped.values()).sort(
        (a, b) => b.total - a.total
      );

      return {
        data: {
          reporting_currency: reportingCurrency,
          categories,
        },
        references: filtered.map(toReference),
      };
    }

    case "get_expenses_by_date_range": {
      const startDate =
        typeof args.start_date === "string" ? args.start_date : undefined;
      const endDate = typeof args.end_date === "string" ? args.end_date : undefined;
      const categoryFilter =
        typeof args.category === "string" ? args.category.toLowerCase() : undefined;
      const minAmount =
        typeof args.min_amount === "number" ? args.min_amount : undefined;

      let filtered = filterByDates(allReceipts, startDate, endDate);
      if (categoryFilter) {
        filtered = filtered.filter((r) =>
          (r.category ?? "").toLowerCase().includes(categoryFilter)
        );
      }
      if (minAmount !== undefined) {
        filtered = filtered.filter((r) => getEffectiveAmount(r) >= minAmount);
      }

      const total = filtered
        .reduce((acc, r) => acc.plus(getEffectiveAmount(r)), new Decimal(0))
        .toNumber();

      return {
        data: {
          start_date: startDate ?? null,
          end_date: endDate ?? null,
          reporting_currency: reportingCurrency,
          receipt_count: filtered.length,
          total_amount: roundMoney(total, reportingCurrency),
          expenses: filtered.map((r) => ({
            id: r.id,
            merchant: r.merchant_name,
            date: r.receipt_date,
            category: r.category,
            original_amount: r.original_amount,
            original_currency: r.original_currency,
            converted_amount: r.converted_amount,
            verification_status: r.verification_status,
          })),
        },
        references: filtered.map(toReference),
      };
    }

    case "get_top_merchants": {
      const limit =
        typeof args.limit === "number" && args.limit > 0
          ? Math.min(25, Math.floor(args.limit))
          : 5;

      const byMerchant = new Map<
        string,
        { merchant: string; total: number; count: number; receiptIds: string[] }
      >();

      for (const r of allReceipts) {
        const name = r.merchant_name || "Unknown Merchant";
        const cur = byMerchant.get(name) ?? {
          merchant: name,
          total: 0,
          count: 0,
          receiptIds: [],
        };
        cur.total = roundMoney(
          new Decimal(cur.total).plus(getEffectiveAmount(r)).toNumber(),
          reportingCurrency
        );
        cur.count += 1;
        cur.receiptIds.push(r.id);
        byMerchant.set(name, cur);
      }

      const top = Array.from(byMerchant.values())
        .sort((a, b) => b.total - a.total)
        .slice(0, limit);

      const refIds = new Set(top.flatMap((t) => t.receiptIds));
      return {
        data: {
          reporting_currency: reportingCurrency,
          top_merchants: top.map(({ merchant, total, count }) => ({
            merchant,
            total,
            count,
          })),
        },
        references: allReceipts.filter((r) => refIds.has(r.id)).map(toReference),
      };
    }

    case "get_duplicate_receipts": {
      const duplicates = allReceipts.filter(
        (r) =>
          r.duplicate_status === "exact_duplicate" ||
          r.duplicate_status === "likely_duplicate"
      );
      const matchedIds = new Set<string>();
      for (const d of duplicates) {
        matchedIds.add(d.id);
        if (d.duplicate_of_receipt_id) matchedIds.add(d.duplicate_of_receipt_id);
      }

      return {
        data: {
          duplicate_count: duplicates.length,
          duplicates: duplicates.map((d) => ({
            id: d.id,
            merchant: d.merchant_name,
            date: d.receipt_date,
            amount: d.converted_amount ?? d.original_amount,
            currency: d.converted_amount !== null ? d.reporting_currency : d.original_currency,
            duplicate_status: d.duplicate_status,
            duplicate_confidence: d.duplicate_confidence,
            duplicate_of_receipt_id: d.duplicate_of_receipt_id,
          })),
        },
        references: allReceipts.filter((r) => matchedIds.has(r.id)).map(toReference),
      };
    }

    case "get_pending_receipts": {
      const pending = allReceipts.filter(
        (r) => r.verification_status !== "verified"
      );
      return {
        data: {
          pending_count: pending.length,
          pending_receipts: pending.map((r) => ({
            id: r.id,
            merchant: r.merchant_name,
            date: r.receipt_date,
            amount: r.original_amount,
            currency: r.original_currency,
            verification_status: r.verification_status,
            unresolved_warnings: r.warnings
              .filter((w) => !w.resolved)
              .map((w) => w.message),
          })),
        },
        references: pending.map(toReference),
      };
    }

    case "get_tax_summary": {
      const startDate =
        typeof args.start_date === "string" ? args.start_date : undefined;
      const endDate = typeof args.end_date === "string" ? args.end_date : undefined;
      const filtered = filterByDates(allReceipts, startDate, endDate);

      let totalTaxReporting = new Decimal(0);
      let receiptsWithTax = 0;
      let receiptsMissingTax = 0;

      const items = filtered.map((r) => {
        let convertedTax: number | null = null;
        if (r.tax_amount !== null) {
          receiptsWithTax += 1;
          if (r.original_currency === reportingCurrency) {
            convertedTax = r.tax_amount;
          } else if (r.exchange_rate !== null) {
            convertedTax = roundMoney(
              new Decimal(r.tax_amount).times(r.exchange_rate).toNumber(),
              reportingCurrency
            );
          }
          if (convertedTax !== null) {
            totalTaxReporting = totalTaxReporting.plus(convertedTax);
          }
        } else {
          receiptsMissingTax += 1;
        }
        return {
          id: r.id,
          merchant: r.merchant_name,
          date: r.receipt_date,
          original_tax: r.tax_amount,
          original_currency: r.original_currency,
          converted_tax: convertedTax,
          reporting_currency: reportingCurrency,
        };
      });

      return {
        data: {
          reporting_currency: reportingCurrency,
          total_tax_converted: roundMoney(
            totalTaxReporting.toNumber(),
            reportingCurrency
          ),
          receipts_with_tax: receiptsWithTax,
          receipts_missing_tax: receiptsMissingTax,
          breakdown: items,
        },
        references: filtered.map(toReference),
      };
    }

    case "get_expenses_by_currency": {
      const currencyFilter =
        typeof args.currency === "string"
          ? args.currency.trim().toUpperCase()
          : undefined;

      const filtered = currencyFilter
        ? allReceipts.filter(
            (r) => (r.original_currency ?? "").toUpperCase() === currencyFilter
          )
        : allReceipts;

      const grouped = new Map<
        string,
        {
          original_currency: string;
          receipt_count: number;
          original_total: number;
          converted_total: number;
        }
      >();

      for (const r of filtered) {
        const curCode = r.original_currency || "UNKNOWN";
        const cur = grouped.get(curCode) ?? {
          original_currency: curCode,
          receipt_count: 0,
          original_total: 0,
          converted_total: 0,
        };
        cur.receipt_count += 1;
        if (r.original_amount !== null) {
          cur.original_total = roundMoney(
            new Decimal(cur.original_total).plus(r.original_amount).toNumber(),
            curCode === "UNKNOWN" ? reportingCurrency : curCode
          );
        }
        cur.converted_total = roundMoney(
          new Decimal(cur.converted_total).plus(getEffectiveAmount(r)).toNumber(),
          reportingCurrency
        );
        grouped.set(curCode, cur);
      }

      return {
        data: {
          reporting_currency: reportingCurrency,
          currencies: Array.from(grouped.values()),
        },
        references: filtered.map(toReference),
      };
    }

    case "get_policy_violations": {
      const status = typeof args.status === "string" ? args.status : undefined;
      const violations = status
        ? state.policy_violations.filter((v) => v.status === status)
        : state.policy_violations;

      const refIds = new Set(violations.map((v) => v.receipt_id));
      return {
        data: {
          violation_count: violations.length,
          violations,
        },
        references: allReceipts.filter((r) => refIds.has(r.id)).map(toReference),
      };
    }

    case "get_receipt_details": {
      const receiptId =
        typeof args.receipt_id === "string" ? args.receipt_id : undefined;
      const merchantQuery =
        typeof args.merchant_query === "string"
          ? args.merchant_query.toLowerCase()
          : undefined;
      const minAmount =
        typeof args.min_amount === "number" ? args.min_amount : undefined;
      const maxAmount =
        typeof args.max_amount === "number" ? args.max_amount : undefined;

      let matches = allReceipts;
      if (receiptId) {
        matches = matches.filter((r) => r.id === receiptId);
      }
      if (merchantQuery) {
        matches = matches.filter(
          (r) =>
            (r.merchant_name ?? "").toLowerCase().includes(merchantQuery) ||
            r.file_name.toLowerCase().includes(merchantQuery)
        );
      }
      if (minAmount !== undefined) {
        matches = matches.filter((r) => getEffectiveAmount(r) >= minAmount);
      }
      if (maxAmount !== undefined) {
        matches = matches.filter((r) => getEffectiveAmount(r) <= maxAmount);
      }

      return {
        data: {
          match_count: matches.length,
          receipts: matches.slice(0, 20),
        },
        references: matches.slice(0, 20).map(toReference),
      };
    }

    default:
      return {
        data: { error: `Unknown tool: ${toolName}` },
        references: [],
      };
  }
}
