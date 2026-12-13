import crypto from "node:crypto";
import Decimal from "decimal.js";
import type { ConversionStatus, ExchangeRateRecord, Receipt } from "@/lib/types";
import { roundMoney } from "@/lib/utils";

export interface FxFetchResult {
  rate: number;
  appliedDate: string;
  source: string;
  cached: boolean;
}

export interface ReceiptConversionOutcome {
  converted_amount: number | null;
  reporting_currency: string;
  exchange_rate: number | null;
  applied_rate_date: string | null;
  exchange_rate_source: string | null;
  conversion_status: ConversionStatus;
  newCacheRecord?: ExchangeRateRecord;
}

export const KNOWN_FRANKFURTER_CURRENCIES = new Set([
  "AUD", "BGN", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP",
  "HKD", "HUF", "IDR", "ILS", "INR", "ISK", "JPY", "KRW", "MXN", "MYR",
  "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR",
]);

function shiftIsoDate(isoDate: string, daysDelta: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + daysDelta);
  return dt.toISOString().slice(0, 10);
}

function getTodayUtcIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export type FetchLike = typeof fetch;

// Deduplicate concurrent network lookups for identical currency/date pairs
const inflightLookups = new Map<string, Promise<FxFetchResult | { error: "unsupported" | "unavailable"; detail: string }>>();

export async function fetchHistoricalExchangeRate(
  baseCurrency: string,
  targetCurrency: string,
  requestedDate: string,
  cache: ExchangeRateRecord[],
  fetchImpl: FetchLike = fetch
): Promise<FxFetchResult | { error: "unsupported" | "unavailable"; detail: string }> {
  const base = baseCurrency.trim().toUpperCase();
  const target = targetCurrency.trim().toUpperCase();

  if (base === target) {
    return {
      rate: 1,
      appliedDate: requestedDate,
      source: "Identity (1:1)",
      cached: true,
    };
  }

  // Check database cache first
  const cached = cache.find(
    (r) =>
      r.base_currency === base &&
      r.target_currency === target &&
      r.requested_date === requestedDate
  );
  if (cached) {
    return {
      rate: cached.rate,
      appliedDate: cached.applied_rate_date,
      source: cached.source,
      cached: true,
    };
  }

  // Cannot fetch a genuine historical rate for a future date
  if (requestedDate > getTodayUtcIso()) {
    return {
      error: "unavailable",
      detail: `Receipt date ${requestedDate} is in the future; historical rate unavailable.`,
    };
  }

  const lookupKey = `${base}:${target}:${requestedDate}`;
  const existing = inflightLookups.get(lookupKey);
  if (existing && fetchImpl === fetch) {
    return existing;
  }

  const promise = (async (): Promise<
    FxFetchResult | { error: "unsupported" | "unavailable"; detail: string }
  > => {
    // 1. Try Frankfurter v1 historical endpoint (auto-rolls back weekends/holidays to latest business day)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const v1Url = `https://api.frankfurter.dev/v1/${encodeURIComponent(
        requestedDate
      )}?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(target)}`;

      const res = await fetchImpl(v1Url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = (await res.json()) as {
          base?: string;
          date?: string;
          rates?: Record<string, number>;
        };
        const rate = data.rates?.[target];
        if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
          const appliedDate = data.date || requestedDate;
          return {
            rate,
            appliedDate,
            source:
              appliedDate !== requestedDate
                ? `Frankfurter API v1 (prior business day ${appliedDate})`
                : "Frankfurter API v1 (ECB)",
            cached: false,
          };
        }
      }
    } catch {
      // Fall through to v2 attempt
    }

    // 2. Try Frankfurter v2 range lookback (handles extended currency list + weekend/holiday lookback)
    try {
      const fromDate = shiftIsoDate(requestedDate, -7);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const v2Url = `https://api.frankfurter.dev/v2/rates?from=${encodeURIComponent(
        fromDate
      )}&to=${encodeURIComponent(requestedDate)}&base=${encodeURIComponent(
        base
      )}&quotes=${encodeURIComponent(target)}`;

      const res = await fetchImpl(v2Url, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timer);

      if (res.ok) {
        const rows = (await res.json()) as Array<{
          date?: string;
          base?: string;
          quote?: string;
          rate?: number;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          const valid = rows
            .filter(
              (r) =>
                r.quote?.toUpperCase() === target &&
                typeof r.rate === "number" &&
                Number.isFinite(r.rate) &&
                r.rate > 0 &&
                typeof r.date === "string" &&
                r.date <= requestedDate
            )
            .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));

          if (valid.length > 0) {
            const best = valid[0];
            const appliedDate = best.date!;
            return {
              rate: best.rate!,
              appliedDate,
              source:
                appliedDate !== requestedDate
                  ? `Frankfurter API v2 (prior business day ${appliedDate})`
                  : "Frankfurter API v2",
              cached: false,
            };
          }
        }
        return {
          error: "unsupported",
          detail: `Frankfurter returned no rate for ${base} -> ${target} around ${requestedDate}.`,
        };
      }

      if (res.status === 404 || res.status === 422 || res.status === 400) {
        return {
          error: "unsupported",
          detail: `Currency pair ${base}/${target} is not supported by Frankfurter.`,
        };
      }

      return {
        error: "unavailable",
        detail: `Frankfurter API returned HTTP ${res.status}.`,
      };
    } catch (err) {
      return {
        error: "unavailable",
        detail:
          err instanceof Error
            ? `Exchange rate lookup failed: ${err.message}`
            : "Exchange rate lookup failed.",
      };
    }
  })();

  if (fetchImpl === fetch) {
    inflightLookups.set(lookupKey, promise);
    try {
      return await promise;
    } finally {
      inflightLookups.delete(lookupKey);
    }
  }
  return promise;
}

export function calculateConvertedMoney(
  originalAmount: number,
  rate: number,
  targetCurrency: string
): number {
  const decimals = targetCurrency.toUpperCase() === "JPY" ? 0 : 2;
  return new Decimal(originalAmount)
    .times(new Decimal(rate))
    .toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP)
    .toNumber();
}

export async function convertReceiptAmount(
  receipt: Pick<
    Receipt,
    "original_amount" | "original_currency" | "receipt_date"
  >,
  reportingCurrency: string,
  cache: ExchangeRateRecord[],
  fetchImpl: FetchLike = fetch
): Promise<ReceiptConversionOutcome> {
  const target = reportingCurrency.trim().toUpperCase();
  const base = receipt.original_currency?.trim().toUpperCase() || null;

  if (
    receipt.original_amount === null ||
    receipt.original_amount === undefined ||
    !Number.isFinite(receipt.original_amount) ||
    !base ||
    !/^[A-Z]{3}$/.test(base)
  ) {
    return {
      converted_amount: null,
      reporting_currency: target,
      exchange_rate: null,
      applied_rate_date: null,
      exchange_rate_source: null,
      conversion_status: "missing_inputs",
    };
  }

  if (base === target) {
    return {
      converted_amount: roundMoney(receipt.original_amount, target),
      reporting_currency: target,
      exchange_rate: 1,
      applied_rate_date: receipt.receipt_date ?? null,
      exchange_rate_source: "Identity (1:1)",
      conversion_status: "same_currency",
    };
  }

  if (!receipt.receipt_date || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.receipt_date)) {
    return {
      converted_amount: null,
      reporting_currency: target,
      exchange_rate: null,
      applied_rate_date: null,
      exchange_rate_source: null,
      conversion_status: "missing_inputs",
    };
  }

  const lookup = await fetchHistoricalExchangeRate(
    base,
    target,
    receipt.receipt_date,
    cache,
    fetchImpl
  );

  if ("error" in lookup) {
    return {
      converted_amount: null,
      reporting_currency: target,
      exchange_rate: null,
      applied_rate_date: null,
      exchange_rate_source: lookup.detail,
      conversion_status: lookup.error === "unsupported" ? "unsupported" : "pending",
    };
  }

  const converted = calculateConvertedMoney(
    receipt.original_amount,
    lookup.rate,
    target
  );

  const newCacheRecord: ExchangeRateRecord | undefined = lookup.cached
    ? undefined
    : {
        id: crypto.randomUUID(),
        base_currency: base,
        target_currency: target,
        requested_date: receipt.receipt_date,
        applied_rate_date: lookup.appliedDate,
        rate: lookup.rate,
        source: lookup.source,
        fetched_at: new Date().toISOString(),
      };

  return {
    converted_amount: converted,
    reporting_currency: target,
    exchange_rate: lookup.rate,
    applied_rate_date: lookup.appliedDate,
    exchange_rate_source: lookup.source,
    conversion_status: "converted",
    newCacheRecord,
  };
}
