import { z } from "zod";
import { maxPaise, orderId, orderTypes } from "../orders/model";

export const taxModes = ["UNREGISTERED", "INTRA_STATE", "INTER_STATE"] as const;
export const paymentMethods = ["CASH", "UPI", "CARD"] as const;
export const paymentLabels = { CASH: "Cash", UPI: "UPI", CARD: "Card" };
const paise = z.int().min(0).max(maxPaise);
const positive = paise.min(1);
const rate = z.int().min(0).max(10_000);
const note = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const version = z.int().min(0).max(maxPaise);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const discount = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("NONE"),
    value: z.literal(0),
    reason: z.null().default(null),
  }),
  z.strictObject({ kind: z.literal("FIXED"), value: paise, reason: note(300) }),
  z.strictObject({
    kind: z.literal("PERCENTAGE"),
    value: rate,
    reason: note(300),
  }),
]);
export const adjustmentsSchema = z.strictObject({
  discount,
  packagingPaise: paise,
  deliveryPaise: paise,
});
export type Adjustments = z.output<typeof adjustmentsSchema>;
export const emptyAdjustments: Adjustments = {
  discount: { kind: "NONE", value: 0, reason: null },
  packagingPaise: 0,
  deliveryPaise: 0,
};

export const chargeTax = z.strictObject({
  rateBps: rate,
  inclusive: z.boolean(),
});
export const rounding = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("none"), incrementPaise: z.null() }),
  z.strictObject({
    mode: z.enum(["nearest", "up", "down"]),
    incrementPaise: positive,
  }),
]);
export const issuerSchema = z
  .strictObject({
    name: z.string().trim().min(1),
    legalName: note(500),
    address: note(1000),
    phone: note(100),
    email: note(320),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{3}$/)
      .nullable(),
    currency: z.literal("INR"),
    timezone: z.string().refine((value) => {
      try {
        new Intl.DateTimeFormat("en-IN", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }),
    invoicePrefix: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9]{1,4}$/),
    taxMode: z.enum(taxModes),
  })
  .refine((value) =>
    value.taxMode === "UNREGISTERED"
      ? value.gstin === null
      : !!value.gstin && !!value.address,
  );

export const billPolicySchema = z.strictObject({
  issuer: issuerSchema,
  rounding,
  packagingTax: chargeTax.nullable(),
  deliveryTax: chargeTax.nullable(),
});
export type BillPolicy = z.output<typeof billPolicySchema>;

const safeReference = note(80).refine(
  (value) =>
    value === null ||
    (/^[A-Za-z0-9][A-Za-z0-9/_-]*$/.test(value) &&
      !/^[0-9]{13,19}$/.test(value)),
  "Use a transaction reference without card numbers or spaces.",
);
export const paymentInput = z.discriminatedUnion("method", [
  z.strictObject({
    method: z.literal("CASH"),
    amountPaise: positive,
    cashTenderedPaise: positive,
  }),
  z.strictObject({
    method: z.enum(["UPI", "CARD"]),
    amountPaise: positive,
    reference: safeReference,
  }),
]);
export type PaymentInput = z.output<typeof paymentInput>;
export const previewInput = z.strictObject({
  version,
  adjustments: adjustmentsSchema.optional(),
});
export const saveAdjustmentsInput = z.strictObject({
  version,
  adjustments: adjustmentsSchema,
});
export const settlementInput = z.strictObject({
  version,
  adjustments: adjustmentsSchema,
  fingerprint,
  settlementKey: orderId,
  payments: z.array(paymentInput).max(12),
});
export type PreviewInput = z.output<typeof previewInput>;
export type SaveAdjustmentsInput = z.output<typeof saveAdjustmentsInput>;
export type SettlementInput = z.output<typeof settlementInput>;

const itemSnapshot = z.strictObject({
  orderItemId: orderId,
  menuItemId: orderId,
  menuItemVariantId: orderId.nullable(),
  categoryId: orderId,
  categoryName: z.string(),
  itemName: z.string(),
  itemCode: z.string(),
  variantName: z.string().nullable(),
  quantity: z.int().min(1).max(999),
  unitPricePaise: paise,
  notes: z.string().nullable(),
});
export type BillingLineInput = z.output<typeof itemSnapshot> & {
  taxRateBps: number | null;
  taxInclusive: boolean | null;
};
const components = {
  taxPaise: paise,
  cgstPaise: paise,
  sgstPaise: paise,
  igstPaise: paise,
};
const lineAmounts = {
  sellingPaise: paise,
  preDiscountTaxablePaise: paise,
  discountPaise: paise,
  taxablePaise: paise,
  taxRateBps: rate,
  taxInclusive: z.boolean(),
  includedTaxPaise: paise,
  additionalTaxPaise: paise,
  ...components,
  payablePaise: paise,
};
const invoiceLine = itemSnapshot.extend(lineAmounts);
const chargeLine = z.strictObject(lineAmounts);
const totals = z.strictObject({
  merchandiseSubtotalPaise: paise,
  preDiscountTaxablePaise: paise,
  discountPaise: paise,
  taxablePaise: paise,
  includedTaxPaise: paise,
  additionalTaxPaise: paise,
  ...components,
  chargeTaxPaise: paise,
  packagingPaise: paise,
  deliveryPaise: paise,
  preRoundingPaise: paise,
  roundOffPaise: z.int().min(-maxPaise).max(maxPaise),
  grandTotalPaise: paise,
});
export const billSchema = z.strictObject({
  lines: z.array(invoiceLine).min(1).max(200),
  packaging: chargeLine.nullable(),
  delivery: chargeLine.nullable(),
  totals,
  taxRates: z.array(
    z.strictObject({ rateBps: rate, taxablePaise: paise, ...components }),
  ),
});
export type Bill = z.output<typeof billSchema>;
export type BillLine = z.output<typeof invoiceLine>;
export type ChargeLine = z.output<typeof chargeLine>;
export type TaxAmounts = Pick<ChargeLine, keyof typeof components>;
export const invoiceSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  issuer: issuerSchema,
  customer: z.strictObject({
    name: z.string().nullable(),
    phone: z.string().nullable(),
  }),
  order: z.strictObject({ number: z.string(), type: z.enum(orderTypes) }),
  settledByName: z.string().min(1),
  adjustments: adjustmentsSchema,
  bill: billSchema,
});
export type InvoiceSnapshot = z.output<typeof invoiceSnapshotSchema>;
export type BillPreview = {
  orderId: string;
  orderVersion: number;
  fingerprint: string;
  adjustments: Adjustments;
  bill: Bill;
  taxMode: BillPolicy["issuer"]["taxMode"];
  packagingTax: BillPolicy["packagingTax"];
  deliveryTax: BillPolicy["deliveryTax"];
  enabledMethods: Array<(typeof paymentMethods)[number]>;
};
export type RecordedPayment = {
  id: string;
  method: (typeof paymentMethods)[number];
  amountPaise: number;
  reference: string | null;
  cashTenderedPaise: number | null;
  changePaise: number | null;
  recordedBy: string;
  recordedAt: string;
};
export type InvoiceDetail = {
  id: string;
  orderId: string;
  invoiceNumber: string;
  issuedAt: string;
  createdBy: string;
  grandTotalPaise: number;
  snapshot: InvoiceSnapshot;
  payments: RecordedPayment[];
};
