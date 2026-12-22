import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  calculateConvertedMoney,
  fetchHistoricalExchangeRate,
} from "@/lib/fx/frankfurter";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const from = (sp.get("from") || "USD").trim().toUpperCase();
    const to = (sp.get("to") || "INR").trim().toUpperCase();
    const date = (sp.get("date") || new Date().toISOString().slice(0, 10)).trim();
    const amountRaw = Number(sp.get("amount") || "1");

    if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) {
      return NextResponse.json(
        { error: "Currencies must be 3-letter ISO-4217 codes." },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { error: "Date must use YYYY-MM-DD format." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(amountRaw) || amountRaw < 0) {
      return NextResponse.json(
        { error: "Amount must be a non-negative number." },
        { status: 400 }
      );
    }

    const state = await db.readState();
    const lookup = await fetchHistoricalExchangeRate(
      from,
      to,
      date,
      state.exchange_rates
    );

    if ("error" in lookup) {
      return NextResponse.json(
        {
          error: lookup.detail,
          status: lookup.error,
        },
        { status: lookup.error === "unsupported" ? 422 : 503 }
      );
    }

    const convertedAmount = calculateConvertedMoney(amountRaw, lookup.rate, to);

    if (!lookup.cached && from !== to) {
      await db.mutateState((mutState) => {
        const exists = mutState.exchange_rates.some(
          (r) =>
            r.base_currency === from &&
            r.target_currency === to &&
            r.requested_date === date
        );
        if (!exists) {
          mutState.exchange_rates.push({
            id: crypto.randomUUID(),
            base_currency: from,
            target_currency: to,
            requested_date: date,
            applied_rate_date: lookup.appliedDate,
            rate: lookup.rate,
            source: lookup.source,
            fetched_at: new Date().toISOString(),
          });
        }
      });
    }

    return NextResponse.json({
      from,
      to,
      requestedDate: date,
      appliedDate: lookup.appliedDate,
      rate: lookup.rate,
      amount: amountRaw,
      convertedAmount,
      source: lookup.source,
      cached: lookup.cached,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "FX conversion failed." },
      { status: 500 }
    );
  }
}
