import { z } from "zod";
import type { BillPolicy } from "./model";

export const printFormats = ["58mm", "80mm", "a4"] as const;
export type PrintFormat = (typeof printFormats)[number];
export const printFormatSchema = z.enum(printFormats);

export const printFormatLabels: Record<PrintFormat, string> = {
  "58mm": "58mm Thermal",
  "80mm": "80mm Thermal",
  a4: "A4 Invoice",
};

export const currencyDisplays = ["symbol", "code"] as const;
export type CurrencyDisplay = (typeof currencyDisplays)[number];

export type ReceiptPreferences = {
  defaultFormat: PrintFormat;
  receiptHeader: string | null;
  receiptFooter: string | null;
};

export const defaultReceiptPreferences: ReceiptPreferences = {
  defaultFormat: "80mm",
  receiptHeader: null,
  receiptFooter: null,
};

export function resolvePrintFormat(
  raw: string | string[] | undefined,
  defaultFormat: PrintFormat = "80mm",
): { format: PrintFormat; invalid: boolean } {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value === "")
    return { format: defaultFormat, invalid: false };
  const parsed = printFormatSchema.safeParse(value.trim().toLowerCase());
  if (!parsed.success) return { format: defaultFormat, invalid: true };
  return { format: parsed.data, invalid: false };
}

export function invoiceDocumentTitle(
  taxMode: BillPolicy["issuer"]["taxMode"],
  gstin: string | null,
) {
  return taxMode !== "UNREGISTERED" && gstin ? "TAX INVOICE" : "RECEIPT";
}

export function formatInvoiceMoney(
  paise: number,
  display: CurrencyDisplay = "symbol",
) {
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(paise) / 100);
  const sign = paise < 0 ? "-" : "";
  return sign + (display === "code" ? "INR " : "₹") + formatted;
}

export function formatReceiptDateTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(new Date(iso));
}
