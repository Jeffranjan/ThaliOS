import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { A4Invoice } from "../../components/billing/templates/a4-invoice";
import { ThermalReceipt } from "../../components/billing/templates/thermal-receipt";
import { calculateBill } from "../../lib/billing/calculate";
import {
  emptyAdjustments,
  type Adjustments,
  type BillingLineInput,
  type BillPolicy,
  type InvoiceDetail,
} from "../../lib/billing/model";
import {
  defaultReceiptPreferences,
  formatInvoiceMoney,
  formatReceiptDateTime,
  invoiceDocumentTitle,
  resolvePrintFormat,
  type ReceiptPreferences,
} from "../../lib/billing/print";

const uuid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

const registeredPolicy: BillPolicy = {
  issuer: {
    name: "Spice Courtyard",
    legalName: "Spice Courtyard Hospitality Pvt Ltd",
    address: "42 Residency Road\nBengaluru 560025",
    phone: "+91 80 4000 1234",
    email: "billing@spicecourtyard.in",
    gstin: "29ABCDE1234F1Z5",
    currency: "INR",
    timezone: "Asia/Kolkata",
    invoicePrefix: "SC",
    taxMode: "INTRA_STATE",
  },
  rounding: { mode: "nearest", incrementPaise: 100 },
  packagingTax: { rateBps: 500, inclusive: false },
  deliveryTax: { rateBps: 1800, inclusive: true },
};

function makeLine(
  n: number,
  itemName: string,
  unitPricePaise: number,
  taxRateBps: number,
  taxInclusive: boolean,
  quantity = 1,
  variantName: string | null = null,
): BillingLineInput {
  return {
    orderItemId: uuid(n),
    menuItemId: uuid(100 + n),
    menuItemVariantId: variantName ? uuid(200 + n) : null,
    categoryId: uuid(300),
    categoryName: "Mains",
    itemName,
    itemCode: "ITEM-" + n,
    variantName,
    quantity,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
    notes: "Kitchen-only note",
  };
}

function makeInvoice(options?: {
  policy?: BillPolicy;
  adjustments?: Adjustments;
  lines?: BillingLineInput[];
  zero?: boolean;
  customer?: { name: string | null; phone: string | null };
}): InvoiceDetail {
  const policy = options?.policy ?? registeredPolicy;
  const adjustments = options?.adjustments ?? {
    discount: { kind: "FIXED", value: 10_000, reason: "Festive offer" },
    packagingPaise: 2_000,
    deliveryPaise: 5_900,
  };
  const lines = options?.lines ?? [
    makeLine(
      1,
      "Tandoori Paneer Tikka Platter with Mint Chutney",
      35_000,
      500,
      false,
      2,
      "Full",
    ),
    makeLine(2, "Masala Chai", 10_500, 500, true, 1, null),
  ];
  const bill = calculateBill(lines, "DELIVERY", adjustments, policy);
  const grandTotalPaise = bill.totals.grandTotalPaise;
  const issuedAt = "2026-12-14T06:15:00.000Z";

  return {
    id: uuid(900),
    orderId: uuid(901),
    invoiceNumber: "SC-2627-000124",
    issuedAt,
    createdBy: uuid(1),
    grandTotalPaise,
    snapshot: {
      schemaVersion: 1,
      issuer: policy.issuer,
      customer: options?.customer ?? {
        name: "Ananya Rao",
        phone: "+91 98765 00000",
      },
      order: { number: "ORD-000124", type: "DELIVERY" },
      settledByName: "Ranjan Gupta",
      adjustments,
      bill,
    },
    payments:
      grandTotalPaise === 0
        ? []
        : [
            {
              id: uuid(910),
              method: "CASH",
              amountPaise: 30_000,
              reference: null,
              cashTenderedPaise: 50_000,
              changePaise: 20_000,
              recordedBy: uuid(1),
              recordedAt: issuedAt,
            },
            {
              id: uuid(911),
              method: "UPI",
              amountPaise: grandTotalPaise - 30_000,
              reference: "UPI-SECRET-REF-9988",
              cashTenderedPaise: null,
              changePaise: null,
              recordedBy: uuid(1),
              recordedAt: issuedAt,
            },
          ],
  };
}

describe("print format and formatting utilities", () => {
  it("resolves valid formats, falls back to preference when omitted, and flags unsupported formats", () => {
    expect(resolvePrintFormat(undefined, "58mm")).toEqual({
      format: "58mm",
      invalid: false,
    });
    expect(resolvePrintFormat("", "80mm")).toEqual({
      format: "80mm",
      invalid: false,
    });
    expect(resolvePrintFormat("A4", "80mm")).toEqual({
      format: "a4",
      invalid: false,
    });
    expect(resolvePrintFormat(["58mm", "a4"], "80mm")).toEqual({
      format: "58mm",
      invalid: false,
    });
    expect(resolvePrintFormat("letter", "80mm")).toEqual({
      format: "80mm",
      invalid: true,
    });
  });

  it("distinguishes tax invoice vs ordinary receipt titles and formats INR symbols or codes", () => {
    expect(invoiceDocumentTitle("INTRA_STATE", "29ABCDE1234F1Z5")).toBe(
      "TAX INVOICE",
    );
    expect(invoiceDocumentTitle("INTER_STATE", "29ABCDE1234F1Z5")).toBe(
      "TAX INVOICE",
    );
    expect(invoiceDocumentTitle("UNREGISTERED", null)).toBe("RECEIPT");
    expect(formatInvoiceMoney(100_000, "symbol")).toBe("₹1,000.00");
    expect(formatInvoiceMoney(-4_200, "code")).toBe("-INR 42.00");
    expect(
      formatReceiptDateTime("2026-12-14T06:15:00.000Z", "Asia/Kolkata"),
    ).toContain("11:45");
  });
});

describe("invoice and thermal receipt template rendering", () => {
  const preferences: ReceiptPreferences = {
    defaultFormat: "80mm",
    receiptHeader: "Welcome to Spice Courtyard",
    receiptFooter: "Thank you for dining with us!",
  };

  it("renders 58mm, 80mm and A4 templates with persisted invoice data and hides internal notes/UPI references", () => {
    const invoice = makeInvoice();
    for (const format of ["58mm", "80mm"] as const) {
      const html = renderToStaticMarkup(
        createElement(ThermalReceipt, { invoice, format, preferences }),
      );
      expect(html).toContain('data-receipt-format="' + format + '"');
      expect(html).toContain("TAX INVOICE");
      expect(html).toContain("SC-2627-000124");
      expect(html).toContain("ORD-000124");
      expect(html).toContain("Spice Courtyard");
      expect(html).toContain("29ABCDE1234F1Z5");
      expect(html).toContain(
        "Tandoori Paneer Tikka Platter with Mint Chutney (Full)",
      );
      expect(html).toContain("Ranjan Gupta");
      expect(html).toContain("Cash received");
      expect(html).toContain("Change returned");
      expect(html).toContain("Welcome to Spice Courtyard");
      expect(html).toContain("Thank you for dining with us!");
      expect(html).not.toContain("Kitchen-only note");
      expect(html).not.toContain("UPI-SECRET-REF-9988");
    }

    const a4Html = renderToStaticMarkup(
      createElement(A4Invoice, {
        invoice,
        preferences,
        currencyDisplay: "code",
      }),
    );
    expect(a4Html).toContain('data-receipt-format="a4"');
    expect(a4Html).toContain("INR ");
    expect(a4Html).toContain("Festive offer");
    expect(a4Html).toContain("Packaging charge");
    expect(a4Html).toContain("Delivery charge");
    expect(a4Html).toContain("Tax Summary");
  });

  it("renders unregistered zero-value invoices without customer or GSTIN details", () => {
    const unregistered: BillPolicy = {
      ...registeredPolicy,
      issuer: {
        ...registeredPolicy.issuer,
        gstin: null,
        taxMode: "UNREGISTERED",
        legalName: null,
        phone: null,
        email: null,
      },
      rounding: { mode: "none", incrementPaise: null },
    };
    const invoice = makeInvoice({
      policy: unregistered,
      adjustments: {
        discount: { kind: "PERCENTAGE", value: 10_000, reason: null },
        packagingPaise: 0,
        deliveryPaise: 0,
      },
      lines: [makeLine(1, "Plain Rice", 12_000, 0, false)],
      customer: { name: null, phone: null },
    });
    const html = renderToStaticMarkup(
      createElement(ThermalReceipt, {
        invoice,
        format: "80mm",
        preferences: defaultReceiptPreferences,
      }),
    );
    expect(html).toContain("RECEIPT");
    expect(html).not.toContain("TAX INVOICE");
    expect(html).not.toContain("GSTIN");
    expect(html).not.toContain("Customer:");
    expect(html).toContain("Settled (Zero-value bill)");
  });

  it("renders zero-discount invoices with round-off cleanly", () => {
    const invoice = makeInvoice({
      adjustments: emptyAdjustments,
      lines: [makeLine(1, "Filter Coffee", 9_442, 0, false)],
    });
    const html = renderToStaticMarkup(
      createElement(ThermalReceipt, {
        invoice,
        format: "58mm",
        preferences: defaultReceiptPreferences,
      }),
    );
    expect(html).toContain("Round-off");
    expect(html).not.toContain("Discount");
  });
});
