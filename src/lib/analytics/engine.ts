import Decimal from "decimal.js";
import type { AppDatabaseState, Receipt } from "@/lib/types";
import { roundMoney } from "@/lib/utils";

export interface DashboardInsight {
  id: string;
  severity: "info" | "warning" | "critical" | "positive";
  title: string;
  detail: string;
  href?: string;
}

export interface AnalyticsSummary {
  reportingCurrency: string;
  totalExpenses: number;
  totalTax: number;
  receiptCount: number;
  verifiedCount: number;
  pendingVerificationCount: number;
  duplicateCount: number;
  pendingFxCount: number;
  averageExpense: number;
  currentMonthSpend: number;
  previousMonthSpend: number;
  monthOverMonthPct: number | null;
  forecastNextMonth: number | null;
  spendingByCategory: Array<{
    category: string;
    amount: number;
    count: number;
    sharePct: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    label: string;
    amount: number;
    tax: number;
    count: number;
  }>;
  weeklyTrend: Array<{
    week: string;
    label: string;
    amount: number;
    count: number;
  }>;
  currencyDistribution: Array<{
    currency: string;
    originalTotal: number;
    convertedTotal: number;
    count: number;
  }>;
  topMerchants: Array<{
    merchant: string;
    amount: number;
    count: number;
  }>;
  expenseComparison: Array<{
    category: string;
    currentMonth: number;
    previousMonth: number;
  }>;
  insights: DashboardInsight[];
}

function effectiveConvertedAmount(r: Receipt, reportingCurrency: string): number | null {
  if (r.converted_amount !== null) return r.converted_amount;
  if (
    r.original_amount !== null &&
    r.original_currency?.toUpperCase() === reportingCurrency.toUpperCase()
  ) {
    return r.original_amount;
  }
  return null;
}

function effectiveConvertedTax(r: Receipt, reportingCurrency: string): number {
  if (r.tax_amount === null) return 0;
  if (r.original_currency?.toUpperCase() === reportingCurrency.toUpperCase()) {
    return r.tax_amount;
  }
  if (r.exchange_rate !== null) {
    return roundMoney(
      new Decimal(r.tax_amount).times(r.exchange_rate).toNumber(),
      reportingCurrency
    );
  }
  return 0;
}

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  const names = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  if (idx >= 0 && idx < 12) return `${names[idx]} ${y}`;
  return ym;
}

function getIsoWeekKey(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return "Unknown";
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function computeAnalytics(state: AppDatabaseState): AnalyticsSummary {
  const reportingCurrency = state.settings.reporting_currency;
  const receipts = state.receipts;

  let totalDec = new Decimal(0);
  let totalTaxDec = new Decimal(0);
  let convertibleCount = 0;

  let verifiedCount = 0;
  let pendingVerificationCount = 0;
  let duplicateCount = 0;
  let pendingFxCount = 0;

  const categoryMap = new Map<string, { amount: Decimal; count: number }>();
  const monthMap = new Map<string, { amount: Decimal; tax: Decimal; count: number }>();
  const weekMap = new Map<string, { amount: Decimal; count: number }>();
  const currencyMap = new Map<
    string,
    { originalTotal: Decimal; convertedTotal: Decimal; count: number }
  >();
  const merchantMap = new Map<string, { amount: Decimal; count: number }>();

  for (const r of receipts) {
    if (r.verification_status === "verified") verifiedCount++;
    else pendingVerificationCount++;

    if (
      r.duplicate_status === "exact_duplicate" ||
      r.duplicate_status === "likely_duplicate"
    ) {
      duplicateCount++;
    }

    const amt = effectiveConvertedAmount(r, reportingCurrency);
    if (amt === null && r.original_amount !== null) {
      pendingFxCount++;
    }
    const numericAmt = amt ?? 0;
    const taxAmt = effectiveConvertedTax(r, reportingCurrency);

    if (amt !== null) {
      totalDec = totalDec.plus(amt);
      convertibleCount++;
    }
    totalTaxDec = totalTaxDec.plus(taxAmt);

    // Category
    const cat = r.category || "Uncategorized";
    const catEntry = categoryMap.get(cat) ?? { amount: new Decimal(0), count: 0 };
    catEntry.amount = catEntry.amount.plus(numericAmt);
    catEntry.count += 1;
    categoryMap.set(cat, catEntry);

    // Month
    if (r.receipt_date && /^\d{4}-\d{2}-\d{2}$/.test(r.receipt_date)) {
      const ym = r.receipt_date.slice(0, 7);
      const mEntry = monthMap.get(ym) ?? {
        amount: new Decimal(0),
        tax: new Decimal(0),
        count: 0,
      };
      mEntry.amount = mEntry.amount.plus(numericAmt);
      mEntry.tax = mEntry.tax.plus(taxAmt);
      mEntry.count += 1;
      monthMap.set(ym, mEntry);

      const wk = getIsoWeekKey(r.receipt_date);
      const wEntry = weekMap.get(wk) ?? { amount: new Decimal(0), count: 0 };
      wEntry.amount = wEntry.amount.plus(numericAmt);
      wEntry.count += 1;
      weekMap.set(wk, wEntry);
    }

    // Currency
    const origCur = r.original_currency || "UNKNOWN";
    const cEntry = currencyMap.get(origCur) ?? {
      originalTotal: new Decimal(0),
      convertedTotal: new Decimal(0),
      count: 0,
    };
    if (r.original_amount !== null) {
      cEntry.originalTotal = cEntry.originalTotal.plus(r.original_amount);
    }
    cEntry.convertedTotal = cEntry.convertedTotal.plus(numericAmt);
    cEntry.count += 1;
    currencyMap.set(origCur, cEntry);

    // Merchant
    const merch = r.merchant_name || "Unknown Merchant";
    const mrEntry = merchantMap.get(merch) ?? { amount: new Decimal(0), count: 0 };
    mrEntry.amount = mrEntry.amount.plus(numericAmt);
    mrEntry.count += 1;
    merchantMap.set(merch, mrEntry);
  }

  const totalExpenses = roundMoney(totalDec.toNumber(), reportingCurrency);
  const totalTax = roundMoney(totalTaxDec.toNumber(), reportingCurrency);
  const averageExpense =
    convertibleCount > 0
      ? roundMoney(totalDec.div(convertibleCount).toNumber(), reportingCurrency)
      : 0;

  const monthlyTrend = Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      label: formatMonthLabel(month),
      amount: roundMoney(v.amount.toNumber(), reportingCurrency),
      tax: roundMoney(v.tax.toNumber(), reportingCurrency),
      count: v.count,
    }));

  const weeklyTrend = Array.from(weekMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([week, v]) => ({
      week,
      label: week,
      amount: roundMoney(v.amount.toNumber(), reportingCurrency),
      count: v.count,
    }));

  const sortedCategories = Array.from(categoryMap.entries())
    .map(([category, v]) => {
      const amount = roundMoney(v.amount.toNumber(), reportingCurrency);
      const sharePct =
        totalExpenses > 0
          ? new Decimal(amount).div(totalExpenses).times(100).toDecimalPlaces(1).toNumber()
          : 0;
      return { category, amount, count: v.count, sharePct };
    })
    .sort((a, b) => b.amount - a.amount);

  const currencyDistribution = Array.from(currencyMap.entries())
    .map(([currency, v]) => ({
      currency,
      originalTotal: roundMoney(
        v.originalTotal.toNumber(),
        currency === "UNKNOWN" ? reportingCurrency : currency
      ),
      convertedTotal: roundMoney(v.convertedTotal.toNumber(), reportingCurrency),
      count: v.count,
    }))
    .sort((a, b) => b.convertedTotal - a.convertedTotal);

  const topMerchants = Array.from(merchantMap.entries())
    .map(([merchant, v]) => ({
      merchant,
      amount: roundMoney(v.amount.toNumber(), reportingCurrency),
      count: v.count,
    }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  // Month-over-month comparison using the latest 2 populated months (or current vs previous calendar month)
  const sortedMonthKeys = monthlyTrend.map((m) => m.month);
  const currentMonthKey = sortedMonthKeys[sortedMonthKeys.length - 1] ?? null;
  const previousMonthKey =
    sortedMonthKeys.length >= 2 ? sortedMonthKeys[sortedMonthKeys.length - 2] : null;

  const currentMonthSpend = currentMonthKey
    ? monthlyTrend.find((m) => m.month === currentMonthKey)?.amount ?? 0
    : 0;
  const previousMonthSpend = previousMonthKey
    ? monthlyTrend.find((m) => m.month === previousMonthKey)?.amount ?? 0
    : 0;

  const monthOverMonthPct =
    previousMonthKey && previousMonthSpend > 0
      ? new Decimal(currentMonthSpend)
          .minus(previousMonthSpend)
          .div(previousMonthSpend)
          .times(100)
          .toDecimalPlaces(1)
          .toNumber()
      : null;

  // Simple historical average forecast when >= 2 months exist
  const forecastNextMonth =
    monthlyTrend.length >= 2
      ? roundMoney(
          monthlyTrend
            .slice(-3)
            .reduce((acc, m) => acc.plus(m.amount), new Decimal(0))
            .div(Math.min(3, monthlyTrend.length))
            .toNumber(),
          reportingCurrency
        )
      : null;

  const expenseComparison = sortedCategories.slice(0, 6).map((cat) => {
    const curAmt = receipts
      .filter(
        (r) =>
          (r.category || "Uncategorized") === cat.category &&
          currentMonthKey &&
          r.receipt_date?.startsWith(currentMonthKey)
      )
      .reduce(
        (acc, r) => acc.plus(effectiveConvertedAmount(r, reportingCurrency) ?? 0),
        new Decimal(0)
      )
      .toNumber();
    const prevAmt = receipts
      .filter(
        (r) =>
          (r.category || "Uncategorized") === cat.category &&
          previousMonthKey &&
          r.receipt_date?.startsWith(previousMonthKey)
      )
      .reduce(
        (acc, r) => acc.plus(effectiveConvertedAmount(r, reportingCurrency) ?? 0),
        new Decimal(0)
      )
      .toNumber();
    return {
      category: cat.category,
      currentMonth: roundMoney(curAmt, reportingCurrency),
      previousMonth: roundMoney(prevAmt, reportingCurrency),
    };
  });

  // Data-grounded insights ONLY
  const insights: DashboardInsight[] = [];
  if (receipts.length > 0) {
    if (sortedCategories[0] && sortedCategories[0].amount > 0) {
      insights.push({
        id: "top-cat",
        severity: "info",
        title: `Largest category: ${sortedCategories[0].category}`,
        detail: `${sortedCategories[0].sharePct}% of tracked spending across ${sortedCategories[0].count} receipt(s).`,
        href: "/analytics",
      });
    }
    if (monthOverMonthPct !== null && currentMonthKey && previousMonthKey) {
      const dir = monthOverMonthPct >= 0 ? "increased" : "decreased";
      insights.push({
        id: "mom-trend",
        severity: monthOverMonthPct > 15 ? "warning" : "positive",
        title: `Monthly spending ${dir} by ${Math.abs(monthOverMonthPct)}%`,
        detail: `Comparing ${formatMonthLabel(currentMonthKey)} against ${formatMonthLabel(
          previousMonthKey
        )}.`,
        href: "/analytics",
      });
    }
    if (pendingVerificationCount > 0) {
      insights.push({
        id: "pending-ver",
        severity: "warning",
        title: `${pendingVerificationCount} receipt(s) waiting for verification`,
        detail: "Review extracted fields and resolve warnings before finalizing your expense report.",
        href: "/inbox?filter=pending",
      });
    }
    if (duplicateCount > 0) {
      insights.push({
        id: "dup-alert",
        severity: "critical",
        title: `${duplicateCount} potential duplicate receipt(s) flagged`,
        detail: "Inspect exact hash or fuzzy merchant/date/amount matches in the Receipt Inbox.",
        href: "/inbox?filter=duplicates",
      });
    }
    const openViolations = state.policy_violations.filter((v) => v.status === "open");
    if (openViolations.length > 0) {
      insights.push({
        id: "pol-alert",
        severity: "critical",
        title: `${openViolations.length} open spending policy violation(s)`,
        detail: `Latest violation: ${openViolations[0].policy_name} on ${openViolations[0].receipt_merchant}.`,
        href: "/policies",
      });
    }
  }

  return {
    reportingCurrency,
    totalExpenses,
    totalTax,
    receiptCount: receipts.length,
    verifiedCount,
    pendingVerificationCount,
    duplicateCount,
    pendingFxCount,
    averageExpense,
    currentMonthSpend,
    previousMonthSpend,
    monthOverMonthPct,
    forecastNextMonth,
    spendingByCategory: sortedCategories,
    monthlyTrend,
    weeklyTrend,
    currencyDistribution,
    topMerchants,
    expenseComparison,
    insights,
  };
}
