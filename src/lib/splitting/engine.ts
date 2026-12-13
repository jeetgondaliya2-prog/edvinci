import Decimal from "decimal.js";
import type { ExpenseSplit, SplitShare, TeamMember } from "@/lib/types";
import { roundMoney } from "@/lib/utils";

/**
 * Splits totalAmount equally among members with exact integer minor-unit remainder distribution
 * so sum(shares.amount) ALWAYS equals totalAmount exactly.
 */
export function buildEqualSplitShares(
  totalAmount: number,
  currency: string,
  members: Array<{ member_id: string; member_name: string }>,
  paidByMemberId: string | null
): SplitShare[] {
  if (members.length === 0) {
    throw new Error("Select at least one team member to split the expense.");
  }
  const decimals = currency.toUpperCase() === "JPY" ? 0 : 2;
  const factor = Math.pow(10, decimals);
  const totalUnits = new Decimal(totalAmount)
    .times(factor)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();

  const count = members.length;
  const baseUnit = Math.floor(totalUnits / count);
  const remainder = totalUnits - baseUnit * count;

  return members.map((m, idx) => {
    const units = baseUnit + (idx < remainder ? 1 : 0);
    const amount = new Decimal(units).div(factor).toNumber();
    const percentage =
      totalAmount > 0
        ? new Decimal(amount).div(totalAmount).times(100).toDecimalPlaces(2).toNumber()
        : roundMoney(100 / count, "USD");
    return {
      member_id: m.member_id,
      member_name: m.member_name,
      amount,
      percentage,
      is_settled: m.member_id === paidByMemberId,
    };
  });
}

export function validateCustomSplitShares(
  totalAmount: number,
  currency: string,
  shares: Array<{
    member_id: string;
    member_name: string;
    amount: number;
    is_settled?: boolean;
  }>,
  paidByMemberId: string | null
): SplitShare[] {
  if (shares.length === 0) {
    throw new Error("At least one split share is required.");
  }
  const roundedTotal = roundMoney(totalAmount, currency);
  const normalized = shares.map((s) => ({
    member_id: s.member_id,
    member_name: s.member_name,
    amount: roundMoney(s.amount, currency),
    percentage:
      roundedTotal > 0
        ? new Decimal(s.amount).div(roundedTotal).times(100).toDecimalPlaces(2).toNumber()
        : 0,
    is_settled: s.is_settled ?? s.member_id === paidByMemberId,
  }));

  const sum = normalized
    .reduce((acc, s) => acc.plus(s.amount), new Decimal(0))
    .toNumber();
  const diff = new Decimal(roundedTotal).minus(sum).abs().toNumber();
  const maxAllowedDrift = currency.toUpperCase() === "JPY" ? 0 : 0.01;
  if (diff > maxAllowedDrift) {
    throw new Error(
      `Custom split shares sum to ${sum.toFixed(
        2
      )} ${currency}, which does not match expense total ${roundedTotal.toFixed(
        2
      )} ${currency}.`
    );
  }

  // Reconcile tiny rounding drift (<= 0.01) onto the first share if needed
  if (diff > 0 && normalized.length > 0) {
    const adjustment = new Decimal(roundedTotal).minus(sum);
    normalized[0].amount = new Decimal(normalized[0].amount)
      .plus(adjustment)
      .toNumber();
  }

  return normalized;
}

export interface SettlementTransfer {
  from_member_id: string;
  from_name: string;
  to_member_id: string;
  to_name: string;
  amount: number;
  currency: string;
}

export interface MemberBalanceSummary {
  member_id: string;
  name: string;
  email: string;
  total_paid: number;
  total_owed: number;
  net_balance: number;
}

export function computeSettlementSummary(
  splits: ExpenseSplit[],
  members: TeamMember[],
  reportingCurrency: string
): {
  balances: MemberBalanceSummary[];
  transfers: SettlementTransfer[];
} {
  const memberMap = new Map<string, TeamMember>();
  for (const m of members) memberMap.set(m.id, m);

  const paidMap = new Map<string, Decimal>();
  const owedMap = new Map<string, Decimal>();

  for (const m of members) {
    paidMap.set(m.id, new Decimal(0));
    owedMap.set(m.id, new Decimal(0));
  }

  for (const split of splits) {
    if (!split.paid_by_member_id) continue;
    for (const share of split.shares) {
      if (share.is_settled || share.member_id === split.paid_by_member_id) {
        continue;
      }
      // Unsettled share owed by share.member_id to paid_by_member_id
      paidMap.set(
        split.paid_by_member_id,
        (paidMap.get(split.paid_by_member_id) ?? new Decimal(0)).plus(share.amount)
      );
      owedMap.set(
        share.member_id,
        (owedMap.get(share.member_id) ?? new Decimal(0)).plus(share.amount)
      );
    }
  }

  const balances: MemberBalanceSummary[] = members.map((m) => {
    const paid = roundMoney((paidMap.get(m.id) ?? new Decimal(0)).toNumber(), reportingCurrency);
    const owed = roundMoney((owedMap.get(m.id) ?? new Decimal(0)).toNumber(), reportingCurrency);
    const net = roundMoney(new Decimal(paid).minus(owed).toNumber(), reportingCurrency);
    return {
      member_id: m.id,
      name: m.name,
      email: m.email,
      total_paid: paid,
      total_owed: owed,
      net_balance: net,
    };
  });

  // Greedy minimal settlement transfer matcher
  const creditors = balances
    .filter((b) => b.net_balance > 0)
    .map((b) => ({ ...b, rem: new Decimal(b.net_balance) }))
    .sort((a, b) => b.rem.minus(a.rem).toNumber());

  const debtors = balances
    .filter((b) => b.net_balance < 0)
    .map((b) => ({ ...b, rem: new Decimal(b.net_balance).abs() }))
    .sort((a, b) => b.rem.minus(a.rem).toNumber());

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = Decimal.min(d.rem, c.rem);
    const rounded = roundMoney(amt.toNumber(), reportingCurrency);
    if (rounded > 0) {
      transfers.push({
        from_member_id: d.member_id,
        from_name: d.name,
        to_member_id: c.member_id,
        to_name: c.name,
        amount: rounded,
        currency: reportingCurrency,
      });
    }
    d.rem = d.rem.minus(amt);
    c.rem = c.rem.minus(amt);
    if (d.rem.lte(0.005)) i++;
    if (c.rem.lte(0.005)) j++;
  }

  return { balances, transfers };
}
