import { describe, expect, it, vi } from "vitest";
import {
  calculateConvertedMoney,
  convertReceiptAmount,
  fetchHistoricalExchangeRate,
} from "@/lib/fx/frankfurter";
import type { ExchangeRateRecord } from "@/lib/types";

describe("Historical Exchange-Rate Engine (Frankfurter)", () => {
  it("calculates exact decimal conversion without floating-point drift", () => {
    expect(calculateConvertedMoney(100, 84.3251, "INR")).toBe(8432.51);
    expect(calculateConvertedMoney(14170, 0.551234, "INR")).toBe(7810.99);
    expect(calculateConvertedMoney(100, 152.49, "JPY")).toBe(15249);
  });

  it("handles same currency 1:1 without external network call", async () => {
    const fetchSpy = vi.fn();
    const res = await convertReceiptAmount(
      { original_amount: 1843.04, original_currency: "INR", receipt_date: "2026-11-18" },
      "INR",
      [],
      fetchSpy as unknown as typeof fetch
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.conversion_status).toBe("same_currency");
    expect(res.converted_amount).toBe(1843.04);
    expect(res.exchange_rate).toBe(1);
  });

  it("uses cached rates before calling Frankfurter API", async () => {
    const cache: ExchangeRateRecord[] = [
      {
        id: "er-1",
        base_currency: "USD",
        target_currency: "INR",
        requested_date: "2026-11-20",
        applied_rate_date: "2026-11-20",
        rate: 84.41,
        source: "Frankfurter API v1 (ECB)",
        fetched_at: "2026-11-21T00:00:00Z",
      },
    ];
    const fetchSpy = vi.fn();
    const res = await convertReceiptAmount(
      { original_amount: 100, original_currency: "USD", receipt_date: "2026-11-20" },
      "INR",
      cache,
      fetchSpy as unknown as typeof fetch
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.conversion_status).toBe("converted");
    expect(res.converted_amount).toBe(8441);
    expect(res.applied_rate_date).toBe("2026-11-20");
  });

  it("records prior business day when Frankfurter rolls back a weekend date", async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        base: "USD",
        date: "2026-11-20",
        rates: { INR: 84.42 },
      }),
    })) as unknown as typeof fetch;

    const lookup = await fetchHistoricalExchangeRate(
      "USD",
      "INR",
      "2026-11-22", // Sunday
      [],
      mockFetch
    );
    expect("error" in lookup).toBe(false);
    if (!("error" in lookup)) {
      expect(lookup.appliedDate).toBe("2026-11-20");
      expect(lookup.rate).toBe(84.42);
      expect(lookup.source).toContain("prior business day 2026-11-20");
    }
  });

  it("marks conversion pending instead of fabricating on network failure", async () => {
    const failingFetch = vi.fn(async () => {
      throw new Error("Network offline");
    }) as unknown as typeof fetch;

    const res = await convertReceiptAmount(
      { original_amount: 50, original_currency: "EUR", receipt_date: "2026-11-12" },
      "INR",
      [],
      failingFetch
    );
    expect(res.conversion_status).toBe("pending");
    expect(res.converted_amount).toBeNull();
    expect(res.exchange_rate).toBeNull();
  });

  it("marks unsupported currencies cleanly when Frankfurter returns 404/422", async () => {
    const unsupportedFetch = vi.fn(async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: "Not found" }),
    })) as unknown as typeof fetch;

    const res = await convertReceiptAmount(
      { original_amount: 50, original_currency: "ZZZ", receipt_date: "2026-11-12" },
      "INR",
      [],
      unsupportedFetch
    );
    expect(res.conversion_status).toBe("unsupported");
    expect(res.converted_amount).toBeNull();
  });
});
