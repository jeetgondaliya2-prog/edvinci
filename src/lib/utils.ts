import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import Decimal from "decimal.js";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function roundMoney(value: number, currency = "USD"): number {
  const decimals = currency.toUpperCase() === "JPY" ? 0 : 2;
  return new Decimal(value).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toNumber();
}

export function formatMoney(
  value: number | null | undefined,
  currency = "INR",
  options?: { compact?: boolean }
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "—";
  }
  const code = (currency || "INR").toUpperCase();
  const decimals = code === "JPY" ? 0 : 2;
  try {
    return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: options?.compact ? 0 : decimals,
      maximumFractionDigits: decimals,
      notation: options?.compact ? "compact" : "standard",
    }).format(value);
  } catch {
    return `${code} ${value.toFixed(decimals)}`;
  }
}

export function formatDateShort(isoDate: string | null | undefined): string {
  if (!isoDate) return "Missing date";
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}
