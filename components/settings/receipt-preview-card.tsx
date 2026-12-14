"use client";

import { A4Invoice } from "@/components/billing/templates/a4-invoice";
import { ThermalReceipt } from "@/components/billing/templates/thermal-receipt";
import { calculateBill } from "@/lib/billing/calculate";
import {
  emptyAdjustments,
  type BillPolicy,
  type InvoiceDetail,
} from "@/lib/billing/model";
import type { PrintFormat, ReceiptPreferences } from "@/lib/billing/print";

const sampleId = "00000000-0000-4000-8000-000000000000";

export function ReceiptPreviewCard({
  restaurantName,
  legalBusinessName,
  address,
  phone,
  email,
  gstin,
  taxMode,
  prefix,
  format,
  header,
  footer,
}: {
  restaurantName: string;
  legalBusinessName: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  taxMode: "UNREGISTERED" | "INTRA_STATE" | "INTER_STATE";
  prefix: string;
  format: PrintFormat;
  header: string | null;
  footer: string | null;
}) {
  const effectiveMode =
    taxMode !== "UNREGISTERED" && gstin && address ? taxMode : "UNREGISTERED";
  const policy: BillPolicy = {
    issuer: {
      name: restaurantName.trim() || "Sample Restaurant",
      legalName: legalBusinessName,
      address:
        effectiveMode === "UNREGISTERED"
          ? address
          : address || "Sample Address",
      phone,
      email,
      gstin: effectiveMode === "UNREGISTERED" ? null : gstin,
      currency: "INR",
      timezone: "Asia/Kolkata",
      invoicePrefix: /^[A-Za-z0-9]{1,4}$/.test(prefix) ? prefix : "TH",
      taxMode: effectiveMode,
    },
    rounding: { mode: "none", incrementPaise: null },
    packagingTax: null,
    deliveryTax: null,
  };

  const bill = calculateBill(
    [
      {
        orderItemId: sampleId,
        menuItemId: sampleId,
        menuItemVariantId: null,
        categoryId: sampleId,
        categoryName: "Sample",
        itemName: "Sample Paneer Tikka",
        itemCode: "SAMPLE-1",
        variantName: null,
        quantity: 2,
        unitPricePaise: 25_000,
        taxRateBps: effectiveMode === "UNREGISTERED" ? 0 : 500,
        taxInclusive: false,
        notes: null,
      },
    ],
    "DINE_IN",
    emptyAdjustments,
    policy,
  );

  const sampleInvoice: InvoiceDetail = {
    id: sampleId,
    orderId: sampleId,
    invoiceNumber: `${policy.issuer.invoicePrefix}-2627-000001`,
    issuedAt: "2026-12-14T06:15:00.000Z",
    createdBy: sampleId,
    grandTotalPaise: bill.totals.grandTotalPaise,
    snapshot: {
      schemaVersion: 1,
      issuer: policy.issuer,
      customer: { name: "Sample Customer", phone: null },
      order: { number: "ORD-000001", type: "DINE_IN" },
      settledByName: "Staff Preview",
      adjustments: emptyAdjustments,
      bill,
    },
    payments: [
      {
        id: sampleId,
        method: "CASH",
        amountPaise: bill.totals.grandTotalPaise,
        reference: null,
        cashTenderedPaise: bill.totals.grandTotalPaise,
        changePaise: 0,
        recordedBy: sampleId,
        recordedAt: "2026-12-14T06:15:00.000Z",
      },
    ],
  };

  const preferences: ReceiptPreferences = {
    defaultFormat: format,
    receiptHeader: header?.trim() || null,
    receiptFooter: footer?.trim() || null,
  };

  return (
    <section
      aria-label="Sample receipt preview"
      className="space-y-3 rounded-xl border bg-muted/35 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Sample Preview Only — Not a saved invoice
        </p>
        <span className="text-xs text-muted-foreground">Format: {format}</span>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-muted/50 p-3">
        <div className="mx-auto w-fit rounded border border-neutral-300 bg-white shadow-xs">
          {format === "a4" ? (
            <A4Invoice invoice={sampleInvoice} preferences={preferences} />
          ) : (
            <ThermalReceipt
              invoice={sampleInvoice}
              format={format}
              preferences={preferences}
            />
          )}
        </div>
      </div>
    </section>
  );
}
