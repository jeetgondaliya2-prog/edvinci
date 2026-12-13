import crypto from "node:crypto";
import Decimal from "decimal.js";
import type {
  AppDatabaseState,
  ExpensePolicy,
  PolicyViolation,
  Receipt,
} from "@/lib/types";
import { roundMoney } from "@/lib/utils";

function getReceiptAmountInCurrency(
  receipt: Receipt,
  targetCurrency: string,
  state: AppDatabaseState
): number | null {
  const target = targetCurrency.toUpperCase();
  if (receipt.original_currency?.toUpperCase() === target && receipt.original_amount !== null) {
    return receipt.original_amount;
  }
  if (receipt.reporting_currency.toUpperCase() === target && receipt.converted_amount !== null) {
    return receipt.converted_amount;
  }
  // Try converting from receipt's converted_amount in reporting_currency to policy currency via cached rate
  if (receipt.converted_amount !== null) {
    const rateRec = state.exchange_rates.find(
      (r) =>
        r.base_currency === receipt.reporting_currency.toUpperCase() &&
        r.target_currency === target &&
        r.requested_date === receipt.receipt_date
    );
    if (rateRec) {
      return roundMoney(
        new Decimal(receipt.converted_amount).times(rateRec.rate).toNumber(),
        target
      );
    }
    const inverseRec = state.exchange_rates.find(
      (r) =>
        r.base_currency === target &&
        r.target_currency === receipt.reporting_currency.toUpperCase() &&
        r.requested_date === receipt.receipt_date
    );
    if (inverseRec && inverseRec.rate > 0) {
      return roundMoney(
        new Decimal(receipt.converted_amount).div(inverseRec.rate).toNumber(),
        target
      );
    }
  }
  return null;
}

export function evaluatePolicies(state: AppDatabaseState): PolicyViolation[] {
  const activePolicies = state.policies.filter((p) => p.is_active);
  const existingMap = new Map<string, PolicyViolation>();
  for (const v of state.policy_violations) {
    existingMap.set(`${v.receipt_id}::${v.policy_id}`, v);
  }

  const violations: PolicyViolation[] = [];

  const pushViolation = (
    receipt: Receipt,
    policy: ExpensePolicy,
    receiptAmount: number,
    allowedAmount: number,
    reason: string
  ) => {
    const key = `${receipt.id}::${policy.id}`;
    const prev = existingMap.get(key);
    const excess = roundMoney(
      Math.max(0, new Decimal(receiptAmount).minus(allowedAmount).toNumber()),
      policy.currency
    );
    violations.push({
      id: prev?.id ?? crypto.randomUUID(),
      receipt_id: receipt.id,
      policy_id: policy.id,
      policy_name: policy.name,
      receipt_merchant: receipt.merchant_name || receipt.file_name,
      receipt_amount: roundMoney(receiptAmount, policy.currency),
      allowed_amount: roundMoney(allowedAmount, policy.currency),
      excess_amount: excess,
      currency: policy.currency,
      reason,
      status: prev?.status ?? "open",
      created_at: prev?.created_at ?? new Date().toISOString(),
    });
  };

  for (const policy of activePolicies) {
    if (policy.policy_type === "category_limit") {
      for (const receipt of state.receipts) {
        if (!receipt.category || !policy.category) continue;
        if (receipt.category.toLowerCase() !== policy.category.toLowerCase()) continue;
        const amount = getReceiptAmountInCurrency(receipt, policy.currency, state);
        if (amount === null) continue;
        if (amount > policy.max_amount) {
          pushViolation(
            receipt,
            policy,
            amount,
            policy.max_amount,
            `${receipt.category} expense (${roundMoney(amount, policy.currency)} ${
              policy.currency
            }) exceeds maximum limit of ${policy.max_amount} ${policy.currency}.`
          );
        }
      }
    } else if (policy.policy_type === "restricted_category") {
      for (const receipt of state.receipts) {
        if (!receipt.category || !policy.category) continue;
        if (receipt.category.toLowerCase() !== policy.category.toLowerCase()) continue;
        const amount = getReceiptAmountInCurrency(receipt, policy.currency, state) ?? 0;
        pushViolation(
          receipt,
          policy,
          amount,
          0,
          `Category "${receipt.category}" is restricted under policy "${policy.name}".`
        );
      }
    } else if (policy.policy_type === "custom_limit") {
      for (const receipt of state.receipts) {
        const amount = getReceiptAmountInCurrency(receipt, policy.currency, state);
        if (amount === null) continue;
        if (amount > policy.max_amount) {
          pushViolation(
            receipt,
            policy,
            amount,
            policy.max_amount,
            `Receipt total (${roundMoney(amount, policy.currency)} ${
              policy.currency
            }) exceeds custom single-receipt cap of ${policy.max_amount} ${policy.currency}.`
          );
        }
      }
    } else if (policy.policy_type === "daily_limit") {
      const byDay = new Map<string, { total: number; receipts: Receipt[] }>();
      for (const receipt of state.receipts) {
        if (!receipt.receipt_date) continue;
        const amount = getReceiptAmountInCurrency(receipt, policy.currency, state);
        if (amount === null) continue;
        const entry = byDay.get(receipt.receipt_date) ?? { total: 0, receipts: [] };
        entry.total = new Decimal(entry.total).plus(amount).toNumber();
        entry.receipts.push(receipt);
        byDay.set(receipt.receipt_date, entry);
      }
      for (const [day, entry] of byDay.entries()) {
        if (entry.total > policy.max_amount && entry.receipts.length > 0) {
          const largest = [...entry.receipts].sort(
            (a, b) =>
              (getReceiptAmountInCurrency(b, policy.currency, state) ?? 0) -
              (getReceiptAmountInCurrency(a, policy.currency, state) ?? 0)
          )[0];
          pushViolation(
            largest,
            policy,
            entry.total,
            policy.max_amount,
            `Combined spending on ${day} (${roundMoney(entry.total, policy.currency)} ${
              policy.currency
            }) exceeds daily limit of ${policy.max_amount} ${policy.currency}.`
          );
        }
      }
    } else if (policy.policy_type === "monthly_limit") {
      const byMonth = new Map<string, { total: number; receipts: Receipt[] }>();
      for (const receipt of state.receipts) {
        if (!receipt.receipt_date) continue;
        const month = receipt.receipt_date.slice(0, 7);
        const amount = getReceiptAmountInCurrency(receipt, policy.currency, state);
        if (amount === null) continue;
        const entry = byMonth.get(month) ?? { total: 0, receipts: [] };
        entry.total = new Decimal(entry.total).plus(amount).toNumber();
        entry.receipts.push(receipt);
        byMonth.set(month, entry);
      }
      for (const [month, entry] of byMonth.entries()) {
        if (entry.total > policy.max_amount && entry.receipts.length > 0) {
          const largest = [...entry.receipts].sort(
            (a, b) =>
              (getReceiptAmountInCurrency(b, policy.currency, state) ?? 0) -
              (getReceiptAmountInCurrency(a, policy.currency, state) ?? 0)
          )[0];
          pushViolation(
            largest,
            policy,
            entry.total,
            policy.max_amount,
            `Combined spending in ${month} (${roundMoney(entry.total, policy.currency)} ${
              policy.currency
            }) exceeds monthly limit of ${policy.max_amount} ${policy.currency}.`
          );
        }
      }
    }
  }

  return violations;
}
