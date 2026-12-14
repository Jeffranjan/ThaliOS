import { describe, expect, it } from "vitest";
import {
  applyPayments,
  calculateBill,
  invoiceNumber,
  invoiceYear,
} from "../../lib/billing/calculate";
import {
  adjustmentsSchema,
  billPolicySchema,
  emptyAdjustments,
  paymentInput,
  settlementInput,
  type Adjustments,
  type BillingLineInput,
  type BillPolicy,
} from "../../lib/billing/model";
import { maxPaise } from "../../lib/orders/model";

const uuid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const policy: BillPolicy = {
  issuer: {
    name: "Restaurant",
    legalName: null,
    address: "Address",
    phone: null,
    email: null,
    gstin: "29ABCDE1234F1Z5",
    currency: "INR",
    timezone: "Asia/Kolkata",
    invoicePrefix: "INV",
    taxMode: "INTRA_STATE",
  },
  rounding: { mode: "none", incrementPaise: null },
  packagingTax: { rateBps: 500, inclusive: false },
  deliveryTax: { rateBps: 1800, inclusive: true },
};
const fixed = (value: number): Adjustments => ({
  ...emptyAdjustments,
  discount: { kind: "FIXED", value, reason: null },
});
const percent = (value: number): Adjustments => ({
  ...emptyAdjustments,
  discount: { kind: "PERCENTAGE", value, reason: null },
});
function line(
  unitPricePaise: number,
  taxRateBps: number | null,
  taxInclusive = false,
  n = 1,
): BillingLineInput {
  return {
    orderItemId: uuid(n),
    menuItemId: uuid(98),
    menuItemVariantId: null,
    categoryId: uuid(99),
    categoryName: "Breads",
    itemName: "Naan",
    itemCode: "NAAN",
    variantName: null,
    notes: null,
    quantity: 1,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
  };
}

describe("billing examples", () => {
  it.each([
    {
      items: [line(100000, 500)],
      adjusts: fixed(10000),
      taxablePaise: 90000,
      taxPaise: 4500,
      payablePaise: 94500,
    },
    {
      items: [line(105000, 500, true)],
      adjusts: emptyAdjustments,
      taxablePaise: 100000,
      taxPaise: 5000,
      payablePaise: 105000,
    },
    {
      items: [line(105000, 500, true), line(50000, 500, false, 2)],
      adjusts: emptyAdjustments,
      taxablePaise: 150000,
      taxPaise: 7500,
      payablePaise: 157500,
    },
    {
      items: [line(105000, 500, true)],
      adjusts: percent(1000),
      taxablePaise: 90000,
      taxPaise: 4500,
      payablePaise: 94500,
    },
    {
      items: [line(60000, 500), line(40000, 1800, false, 2)],
      adjusts: fixed(10000),
      taxablePaise: 90000,
      taxPaise: 9180,
      payablePaise: 99180,
    },
  ])(
    "reconciles reference case with payable $payablePaise",
    ({ items, adjusts, taxablePaise, taxPaise, payablePaise }) => {
      const bill = calculateBill(items, "DINE_IN", adjusts, policy);
      expect(bill.totals).toMatchObject({
        taxablePaise,
        taxPaise,
        grandTotalPaise: payablePaise,
      });
      expect(
        bill.lines.reduce((sum, item) => sum + item.discountPaise, 0),
      ).toBe(bill.totals.discountPaise);
      expect(bill.lines.reduce((sum, item) => sum + item.taxablePaise, 0)).toBe(
        taxablePaise,
      );
      expect(
        bill.totals.includedTaxPaise + bill.totals.additionalTaxPaise,
      ).toBe(taxPaise);
      expect(
        bill.totals.cgstPaise + bill.totals.sgstPaise + bill.totals.igstPaise,
      ).toBe(taxPaise);
    },
  );

  it("allocates fractional discounts by largest remainder and uses saved line order for ties", () => {
    const bill = calculateBill(
      [line(1, 0), line(2, 0, false, 2), line(2, 0, false, 3)],
      "DINE_IN",
      fixed(2),
      policy,
    );
    expect(bill.lines.map((item) => item.discountPaise)).toEqual([0, 1, 1]);
    const tiny = calculateBill(
      [line(1, 0), line(1, 0, false, 2), line(1, 0, false, 3)],
      "DINE_IN",
      fixed(2),
      policy,
    );
    expect(tiny.lines.map((item) => item.discountPaise)).toEqual([1, 1, 0]);
  });

  it("alternates odd fractional GST at the same rate and supports explicitly configured IGST", () => {
    const lines = [
      line(10, 500),
      line(30, 500, false, 2),
      line(10, 500, false, 3),
    ];
    const bill = calculateBill(lines, "DINE_IN", emptyAdjustments, policy);
    expect(
      bill.lines.map((item) => [item.taxPaise, item.cgstPaise, item.sgstPaise]),
    ).toEqual([
      [1, 1, 0],
      [2, 1, 1],
      [1, 0, 1],
    ]);
    const integrated = calculateBill(lines, "DELIVERY", emptyAdjustments, {
      ...policy,
      issuer: { ...policy.issuer, taxMode: "INTER_STATE" },
    });
    expect(integrated.totals).toMatchObject({
      taxPaise: 4,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 4,
    });
  });

  it("taxes applicable packaging and delivery according to their own configured treatment", () => {
    const adjustments = {
      ...fixed(1000),
      packagingPaise: 1000,
      deliveryPaise: 1180,
    };
    const bill = calculateBill(
      [line(1000, 0)],
      "DELIVERY",
      adjustments,
      policy,
    );
    expect(bill.totals).toMatchObject({
      discountPaise: 1000,
      taxablePaise: 2000,
      taxPaise: 230,
      chargeTaxPaise: 230,
      includedTaxPaise: 180,
      additionalTaxPaise: 50,
      grandTotalPaise: 2230,
    });
    expect(() =>
      calculateBill(
        [line(1000, 0)],
        "DINE_IN",
        { ...emptyAdjustments, packagingPaise: 1000 },
        policy,
      ),
    ).toThrow(/Packaging applies/);
    expect(() =>
      calculateBill(
        [line(1000, 0)],
        "TAKEAWAY",
        { ...emptyAdjustments, packagingPaise: 1000 },
        { ...policy, packagingTax: null },
      ),
    ).toThrow(/configure tax treatment/);
    expect(() =>
      calculateBill([line(1000, 0)], "TAKEAWAY", adjustments, policy),
    ).toThrow(/Delivery charges/);
    expect(() =>
      calculateBill([line(1000, 0)], "DELIVERY", adjustments, {
        ...policy,
        deliveryTax: null,
      }),
    ).toThrow(/configure tax treatment/);
  });

  it.each([
    [{ mode: "none" as const, incrementPaise: null }, 94542, 94542, 0],
    [{ mode: "nearest" as const, incrementPaise: 100 }, 94542, 94500, -42],
    [{ mode: "nearest" as const, incrementPaise: 100 }, 94550, 94600, 50],
    [{ mode: "nearest" as const, incrementPaise: 100 }, 94570, 94600, 30],
    [{ mode: "up" as const, incrementPaise: 100 }, 94501, 94600, 99],
    [{ mode: "down" as const, incrementPaise: 100 }, 94599, 94500, -99],
  ])(
    "applies rounding %j to %i paise",
    (rounding, selling, payable, adjustment) => {
      expect(
        calculateBill([line(selling, 0)], "DINE_IN", emptyAdjustments, {
          ...policy,
          rounding,
        }).totals,
      ).toMatchObject({
        preRoundingPaise: selling,
        grandTotalPaise: payable,
        roundOffPaise: adjustment,
      });
    },
  );

  it("validates tax, zero, percentage bounds, discounts and arithmetic limits", () => {
    expect(
      calculateBill([line(12345, 1800)], "DINE_IN", percent(10000), policy)
        .totals.grandTotalPaise,
    ).toBe(0);
    expect(
      calculateBill([line(maxPaise, 0)], "DINE_IN", percent(0), policy).totals
        .grandTotalPaise,
    ).toBe(maxPaise);
    expect(() =>
      calculateBill([line(maxPaise, 500)], "DINE_IN", emptyAdjustments, policy),
    ).toThrow(/supported bill limit/);
    expect(() =>
      calculateBill(
        [{ ...line(maxPaise, 0), quantity: 999 }],
        "DINE_IN",
        emptyAdjustments,
        policy,
      ),
    ).toThrow(/supported bill limit/);
    expect(() =>
      calculateBill([line(999, 0)], "DINE_IN", fixed(1000), policy),
    ).toThrow(/discount cannot exceed/);
    expect(() =>
      calculateBill([line(999, null)], "DINE_IN", emptyAdjustments, policy),
    ).toThrow(/incomplete saved tax/);
    const noGst: BillPolicy = {
      ...policy,
      issuer: { ...policy.issuer, taxMode: "UNREGISTERED", gstin: null },
    };
    expect(
      calculateBill([line(999, null)], "DINE_IN", emptyAdjustments, noGst)
        .totals.taxPaise,
    ).toBe(0);
    expect(() =>
      calculateBill([line(999, 500)], "DINE_IN", emptyAdjustments, noGst),
    ).toThrow(/configured GST treatment/);
    expect(adjustmentsSchema.safeParse(percent(10_001)).success).toBe(false);
    expect(adjustmentsSchema.safeParse(fixed(-1)).success).toBe(false);
    expect(
      billPolicySchema.safeParse({
        ...policy,
        issuer: { ...policy.issuer, gstin: null },
      }).success,
    ).toBe(false);
    expect(
      billPolicySchema.safeParse({
        ...policy,
        issuer: { ...policy.issuer, taxMode: "UNREGISTERED" },
      }).success,
    ).toBe(false);
    expect(
      billPolicySchema.safeParse({
        ...policy,
        issuer: { ...policy.issuer, taxMode: "UNREGISTERED", gstin: null },
      }).success,
    ).toBe(true);
  });
});

describe("payment and invoice invariants", () => {
  const cash = {
    method: "CASH" as const,
    amountPaise: 40000,
    cashTenderedPaise: 50000,
  };
  const upi = {
    method: "UPI" as const,
    amountPaise: 60000,
    reference: "TX-125",
  };
  const card = { method: "CARD" as const, amountPaise: 60000, reference: null };

  it("settles cash, manual UPI/card and splits with exact applied amounts and change", () => {
    expect(applyPayments(100000, [cash, upi])).toEqual([
      { ...cash, changePaise: 10000, reference: null },
      { ...upi, cashTenderedPaise: null, changePaise: null },
    ]);
    expect(applyPayments(60000, [card])).toEqual([
      { ...card, cashTenderedPaise: null, changePaise: null },
    ]);
    expect(
      applyPayments(40000, [{ ...cash, cashTenderedPaise: 40000 }])[0]
        .changePaise,
    ).toBe(0);
    expect(applyPayments(0, [])).toEqual([]);
  });

  it("rejects overpayment, underpayment, insufficient cash and spoofed financial inputs", () => {
    expect(() => applyPayments(99999, [cash, upi])).toThrow(/exactly match/);
    expect(() => applyPayments(100001, [cash, upi])).toThrow(/exactly match/);
    expect(() =>
      applyPayments(0, [{ ...cash, amountPaise: 100, cashTenderedPaise: 100 }]),
    ).toThrow(/exactly match/);
    expect(() =>
      applyPayments(40000, [{ ...cash, cashTenderedPaise: 39999 }]),
    ).toThrow(/cover the cash allocation/);
    expect(paymentInput.safeParse({ ...upi, method: "SPLIT" }).success).toBe(
      false,
    );
    expect(paymentInput.safeParse({ ...upi, amountPaise: 0 }).success).toBe(
      false,
    );
    expect(
      paymentInput.safeParse({ ...card, reference: "4111111111111111" })
        .success,
    ).toBe(false);
    expect(
      paymentInput.safeParse({ ...upi, cashTenderedPaise: 60000 }).success,
    ).toBe(false);
    expect(
      settlementInput.safeParse({
        version: 0,
        adjustments: emptyAdjustments,
        fingerprint: "f".repeat(64),
        settlementKey: uuid(1),
        grandTotalPaise: 0,
        recordedBy: uuid(2),
        payments: [],
      }).success,
    ).toBe(false);
  });

  it("uses the business timezone at the financial-year boundary and protects number length", () => {
    expect(
      invoiceYear(new Date("2026-03-31T18:29:59.999Z"), "Asia/Kolkata"),
    ).toBe(2025);
    expect(
      invoiceYear(new Date("2026-03-31T18:30:00.000Z"), "Asia/Kolkata"),
    ).toBe(2026);
    expect(invoiceNumber("TH", 2026, 12)).toBe("TH-2627-000012");
    expect(invoiceNumber("THAL", 2026, 999999)).toHaveLength(16);
    expect(() => invoiceNumber("INV", 2026, 1000000)).toThrow(/exhausted/);
  });
});
