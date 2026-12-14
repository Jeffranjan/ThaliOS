import { describe, expect, it } from "vitest";
import { calculateBill } from "../../lib/billing/calculate";
import {
  emptyAdjustments,
  type BillingLineInput,
  type BillPolicy,
  type InvoiceDetail,
  type RecordedPayment,
} from "../../lib/billing/model";
import {
  aggregateInvoicesForPeriod,
  computeAverageBill,
  shareBps,
  toSafeInt,
} from "../../lib/reports/aggregate";
import {
  buildCsv,
  csvFilename,
  csvInr,
  formatCsvInr,
  sanitizeCsvText,
} from "../../lib/reports/csv";
import {
  businessToday,
  generateTrendBuckets,
  presetRange,
  previousEquivalentRange,
  resolveBucketMode,
  validateDateBounds,
} from "../../lib/reports/date-range";
import {
  dateRangeQuerySchema,
  exportReportQuerySchema,
  itemReportQuerySchema,
} from "../../lib/reports/model";

const uuid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");

const policy: BillPolicy = {
  issuer: {
    name: "Thali Kitchen",
    legalName: null,
    address: "MG Road",
    phone: null,
    email: null,
    gstin: "29ABCDE1234F1Z5",
    currency: "INR",
    timezone: "Asia/Kolkata",
    invoicePrefix: "TK",
    taxMode: "INTRA_STATE",
  },
  rounding: { mode: "none", incrementPaise: null },
  packagingTax: { rateBps: 500, inclusive: false },
  deliveryTax: { rateBps: 500, inclusive: false },
};

function makeLine(
  n: number,
  unitPricePaise: number,
  taxRateBps: number,
  taxInclusive: boolean,
  options?: {
    menuItemId?: string;
    itemName?: string;
    categoryId?: string;
    categoryName?: string;
    quantity?: number;
  },
): BillingLineInput {
  return {
    orderItemId: uuid(n),
    menuItemId: options?.menuItemId ?? uuid(100 + n),
    menuItemVariantId: null,
    categoryId: options?.categoryId ?? uuid(200 + n),
    categoryName: options?.categoryName ?? "Mains",
    itemName: options?.itemName ?? `Item ${n}`,
    itemCode: `CODE-${n}`,
    variantName: null,
    quantity: options?.quantity ?? 1,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
    notes: null,
  };
}

function makeInvoice(
  idNum: number,
  issuedAt: string,
  lines: BillingLineInput[],
  payments: Array<Omit<RecordedPayment, "id" | "recordedBy" | "recordedAt">>,
): InvoiceDetail {
  const bill = calculateBill(lines, "DINE_IN", emptyAdjustments, policy);
  return {
    id: uuid(idNum),
    orderId: uuid(1000 + idNum),
    invoiceNumber: `TK-2627-${String(idNum).padStart(6, "0")}`,
    issuedAt,
    createdBy: uuid(1),
    grandTotalPaise: bill.totals.grandTotalPaise,
    snapshot: {
      schemaVersion: 1,
      issuer: policy.issuer,
      customer: { name: null, phone: null },
      order: {
        number: `ORD-${String(idNum).padStart(6, "0")}`,
        type: "DINE_IN",
      },
      settledByName: "Admin",
      adjustments: emptyAdjustments,
      bill,
    },
    payments: payments.map((p, index) => ({
      ...p,
      id: uuid(2000 + idNum * 10 + index),
      recordedBy: uuid(1),
      recordedAt: issuedAt,
    })),
  };
}

describe("financial reconciliation reference cases", () => {
  it("Case A: prevents join multiplication across 3 items and 2 split payments", () => {
    const inv = makeInvoice(
      1,
      "2026-12-14T07:00:00.000Z",
      [
        makeLine(1, 30_000, 0, false),
        makeLine(2, 40_000, 0, false),
        makeLine(3, 30_000, 0, false),
      ],
      [
        {
          method: "CASH",
          amountPaise: 40_000,
          reference: null,
          cashTenderedPaise: 40_000,
          changePaise: 0,
        },
        {
          method: "UPI",
          amountPaise: 60_000,
          reference: "UPI-1",
          cashTenderedPaise: null,
          changePaise: null,
        },
      ],
    );
    const res = aggregateInvoicesForPeriod([inv], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
    });
    expect(res.overview).toMatchObject({
      totalSalesPaise: 100_000,
      completedOrders: 1,
      collectionsPaise: 100_000,
    });
    expect(res.payments.map((p) => [p.method, p.amountPaise])).toEqual([
      ["CASH", 40_000],
      ["UPI", 60_000],
      ["CARD", 0],
    ]);
  });

  it("Case B: sums identical invoice grand totals independently (no SUM DISTINCT)", () => {
    const inv1 = makeInvoice(
      1,
      "2026-12-14T07:00:00.000Z",
      [makeLine(1, 50_000, 0, false)],
      [
        {
          method: "UPI",
          amountPaise: 50_000,
          reference: null,
          cashTenderedPaise: null,
          changePaise: null,
        },
      ],
    );
    const inv2 = makeInvoice(
      2,
      "2026-12-14T08:00:00.000Z",
      [makeLine(2, 50_000, 0, false)],
      [
        {
          method: "CARD",
          amountPaise: 50_000,
          reference: null,
          cashTenderedPaise: null,
          changePaise: null,
        },
      ],
    );
    const res = aggregateInvoicesForPeriod([inv1, inv2], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
    });
    expect(res.overview).toMatchObject({
      totalSalesPaise: 100_000,
      completedOrders: 2,
      averageBillPaise: 50_000,
    });
  });

  it("Case C: tracks applied cash vs tendered cash and change separately", () => {
    const inv = makeInvoice(
      1,
      "2026-12-14T07:00:00.000Z",
      [makeLine(1, 90_000, 500, false)],
      [
        {
          method: "CASH",
          amountPaise: 94_500,
          reference: null,
          cashTenderedPaise: 100_000,
          changePaise: 5_500,
        },
      ],
    );
    const res = aggregateInvoicesForPeriod([inv], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
    });
    expect(res.overview.totalSalesPaise).toBe(94_500);
    expect(res.payments[0]).toMatchObject({
      method: "CASH",
      amountPaise: 94_500,
      cashTenderedPaise: 100_000,
      changePaise: 5_500,
    });
  });

  it("Case D & E: keeps cancelled orders out of finalized sales and avoids double-counting inclusive tax", () => {
    const inv = makeInvoice(
      1,
      "2026-12-14T07:00:00.000Z",
      [makeLine(1, 105_000, 500, true)],
      [
        {
          method: "CASH",
          amountPaise: 105_000,
          reference: null,
          cashTenderedPaise: 105_000,
          changePaise: 0,
        },
      ],
    );
    const res = aggregateInvoicesForPeriod([inv], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
      cancelledOrders: [{ subtotalPaise: 30_000 }],
    });
    expect(res.overview).toMatchObject({
      totalSalesPaise: 105_000,
      preTaxSalesPaise: 100_000,
      taxPaise: 5_000,
      includedTaxPaise: 5_000,
      additionalTaxPaise: 0,
      cancelledOrders: 1,
      cancelledSubtotalPaise: 30_000,
    });
  });

  it("Case F: groups renamed items deterministically by stable historical IDs", () => {
    const itemId = uuid(777);
    const catId = uuid(888);
    const inv1 = makeInvoice(
      1,
      "2026-12-14T07:00:00.000Z",
      [
        makeLine(1, 20_000, 500, false, {
          menuItemId: itemId,
          itemName: "Old Name",
          categoryId: catId,
          categoryName: "Starters",
        }),
      ],
      [
        {
          method: "CASH",
          amountPaise: 21_000,
          reference: null,
          cashTenderedPaise: 21_000,
          changePaise: 0,
        },
      ],
    );
    const inv2 = makeInvoice(
      2,
      "2026-12-14T09:00:00.000Z",
      [
        makeLine(2, 25_000, 500, false, {
          menuItemId: itemId,
          itemName: "New Name",
          categoryId: catId,
          categoryName: "Appetizers",
        }),
      ],
      [
        {
          method: "CASH",
          amountPaise: 26_250,
          reference: null,
          cashTenderedPaise: 26_250,
          changePaise: 0,
        },
      ],
    );

    const res = aggregateInvoicesForPeriod([inv1, inv2], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({
      menuItemId: itemId,
      itemName: "New Name",
      quantitySold: 2,
      salesPaise: 47_250,
    });
    expect(res.categories).toHaveLength(1);
    expect(res.categories[0]).toMatchObject({
      categoryId: catId,
      categoryName: "Appetizers",
      distinctItems: 1,
      quantitySold: 2,
    });
  });

  it("Case G & H: classifies Asia/Kolkata midnight boundaries by invoice issuance timestamp", () => {
    const beforeMidnightIst = makeInvoice(
      1,
      "2026-12-14T18:29:59.999Z",
      [makeLine(1, 10_000, 0, false)],
      [
        {
          method: "CASH",
          amountPaise: 10_000,
          reference: null,
          cashTenderedPaise: 10_000,
          changePaise: 0,
        },
      ],
    );
    const atMidnightNextDayIst = makeInvoice(
      2,
      "2026-12-14T18:30:00.000Z",
      [makeLine(2, 20_000, 0, false)],
      [
        {
          method: "CASH",
          amountPaise: 20_000,
          reference: null,
          cashTenderedPaise: 20_000,
          changePaise: 0,
        },
      ],
    );
    const dec14 = aggregateInvoicesForPeriod(
      [beforeMidnightIst, atMidnightNextDayIst],
      {
        startDate: "2026-12-14",
        endDate: "2026-12-14",
        timeZone: "Asia/Kolkata",
      },
    );
    const dec15 = aggregateInvoicesForPeriod(
      [beforeMidnightIst, atMidnightNextDayIst],
      {
        startDate: "2026-12-15",
        endDate: "2026-12-15",
        timeZone: "Asia/Kolkata",
      },
    );
    expect(dec14.overview).toMatchObject({
      totalSalesPaise: 10_000,
      completedOrders: 1,
    });
    expect(dec15.overview).toMatchObject({
      totalSalesPaise: 20_000,
      completedOrders: 1,
    });
  });

  it("Case I: returns explicit zeros and zero-filled buckets for an empty reporting period", () => {
    const res = aggregateInvoicesForPeriod([], {
      startDate: "2026-12-14",
      endDate: "2026-12-14",
      timeZone: "Asia/Kolkata",
    });
    expect(res.overview).toMatchObject({
      totalSalesPaise: 0,
      completedOrders: 0,
      averageBillPaise: 0,
    });
    expect(res.trend).toHaveLength(24);
    expect(
      res.trend.every(
        (bucket) => bucket.salesPaise === 0 && bucket.orderCount === 0,
      ),
    ).toBe(true);
    expect(computeAverageBill(0, 0)).toBe(0);
    expect(shareBps(0, 0)).toBe(0);
  });
});

describe("date ranges, query validation, numeric safety, and CSV security", () => {
  it("computes presets, previous periods, and chronological buckets deterministically", () => {
    const now = new Date("2026-12-14T19:00:00.000Z"); // 2026-12-15 00:30 IST
    expect(businessToday("Asia/Kolkata", now)).toBe("2026-12-15");
    expect(presetRange("yesterday", "Asia/Kolkata", now)).toEqual({
      startDate: "2026-12-14",
      endDate: "2026-12-14",
    });
    expect(presetRange("thisMonth", "Asia/Kolkata", now)).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-15",
    });
    expect(presetRange("lastMonth", "Asia/Kolkata", now)).toEqual({
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    expect(previousEquivalentRange("2026-12-08", "2026-12-14")).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-07",
    });
    expect(resolveBucketMode("2026-12-14", "2026-12-14")).toBe("hour");
    expect(resolveBucketMode("2026-12-08", "2026-12-14")).toBe("day");
    expect(resolveBucketMode("2026-09-01", "2026-12-14")).toBe("month");
    expect(generateTrendBuckets("2026-12-12", "2026-12-14")).toHaveLength(3);
  });

  it("rejects invalid date ranges, unwhitelisted sort fields, and unsafe integers", () => {
    expect(validateDateBounds("2026-12-15", "2026-12-14")).toBe(false);
    expect(validateDateBounds("2025-01-01", "2026-12-14")).toBe(false);
    expect(
      dateRangeQuerySchema.safeParse({ startDate: "2026-12-14" }).success,
    ).toBe(false);
    expect(
      itemReportQuerySchema.safeParse({ sortBy: "unit_price;drop" }).success,
    ).toBe(false);
    expect(exportReportQuerySchema.safeParse({ type: "unknown" }).success).toBe(
      false,
    );
    expect(() => toSafeInt("9007199254740992")).toThrow(/safe integer/);
    expect(toSafeInt("12345")).toBe(12345);
  });

  it("sanitizes spreadsheet formula injection and formats CSV INR amounts", () => {
    expect(sanitizeCsvText("=CMD()")).toBe("'=CMD()");
    expect(sanitizeCsvText("+SUM(A1)")).toBe("'+SUM(A1)");
    expect(sanitizeCsvText("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvText("@HYPERLINK")).toBe("'@HYPERLINK");
    expect(sanitizeCsvText("  ＝Total")).toBe("'  ＝Total");
    expect(sanitizeCsvText("\rTotal")).toBe('"\'\nTotal"');
    expect(sanitizeCsvText('Paneer, "Special"')).toBe('"Paneer, ""Special"""');
    expect(formatCsvInr(94550)).toBe("945.50");
    expect(formatCsvInr(-42)).toBe("-0.42");
    expect(buildCsv(["Round-off"], [[csvInr(-42)]])).toContain("\r\n-0.42\r\n");
    expect(csvFilename("daily", "2026-12-01", "2026-12-14")).toBe(
      "thalios-daily-sales-2026-12-01-to-2026-12-14.csv",
    );
    const csv = buildCsv(["Name", "Total (INR)"], [["=Evil", "10.00"]]);
    expect(csv).toContain("'=Evil,10.00");
  });
});
