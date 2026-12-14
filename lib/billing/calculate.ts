import { maxPaise, type OrderDetails } from "../orders/model";
import type {
  Adjustments,
  Bill,
  BillingLineInput,
  BillPolicy,
  ChargeLine,
  PaymentInput,
  TaxAmounts,
} from "./model";

export class BillingError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const base = BigInt(10_000);
const zero = BigInt(0);
const one = BigInt(1);
const two = BigInt(2);
const limit = BigInt(maxPaise);
const emptyTax: TaxAmounts = {
  taxPaise: 0,
  cgstPaise: 0,
  sgstPaise: 0,
  igstPaise: 0,
};
const halfUp = (numerator: bigint, denominator: bigint) =>
  (numerator + denominator / two) / denominator;

function amount(value: bigint) {
  if (value < zero || value > limit)
    throw new BillingError(
      "BILL_LIMIT",
      "This amount exceeds the supported bill limit.",
    );
  return Number(value);
}

function total(values: number[]) {
  return amount(values.reduce((sum, value) => sum + BigInt(value), zero));
}

function allocate(values: number[], discountPaise: number, subtotal: number) {
  if (!discountPaise) return values.map(() => 0);
  const denominator = BigInt(subtotal);
  const allocations = values.map((value, index) => {
    const share = BigInt(value) * BigInt(discountPaise);
    return {
      index,
      floor: Number(share / denominator),
      remainder: share % denominator,
    };
  });
  const left =
    discountPaise -
    allocations.reduce((sum, allocation) => sum + allocation.floor, 0);
  const ordered = [...allocations].sort((a, b) =>
    a.remainder === b.remainder
      ? a.index - b.index
      : a.remainder > b.remainder
        ? -1
        : 1,
  );
  for (const allocation of ordered.slice(0, left)) allocation.floor++;
  return allocations.map(({ floor }) => floor);
}

function taxLine(
  sellingPaise: number,
  discountPaise: number,
  tax: { rateBps: number; inclusive: boolean },
  mode: BillPolicy["issuer"]["taxMode"],
  oddByRate: Map<number, boolean>,
): ChargeLine {
  const taxRateBps = tax.rateBps;
  if (taxRateBps && mode === "UNREGISTERED") {
    throw new BillingError(
      "TAX_CONFIGURATION",
      "The saved tax rates require a configured GST treatment. Ask an Admin to review billing settings.",
    );
  }
  const rate = BigInt(taxRateBps);
  const net = sellingPaise - discountPaise;
  const inclusiveTaxable = (gross: number) =>
    amount(halfUp(BigInt(gross) * base, base + rate));
  const preDiscountTaxablePaise = tax.inclusive
    ? inclusiveTaxable(sellingPaise)
    : sellingPaise;
  const taxablePaise = tax.inclusive ? inclusiveTaxable(net) : net;
  const taxPaise = tax.inclusive
    ? net - taxablePaise
    : amount(halfUp(BigInt(taxablePaise) * rate, base));
  let cgstPaise = 0;
  let sgstPaise = 0;
  if (mode === "INTRA_STATE") {
    const half = Math.floor(taxPaise / 2);
    const odd = taxPaise % 2;
    const giveSgst = oddByRate.get(taxRateBps) ?? false;
    cgstPaise = half + (giveSgst ? 0 : odd);
    sgstPaise = taxPaise - cgstPaise;
    if (odd) oddByRate.set(taxRateBps, !giveSgst);
  }
  const includedTaxPaise = tax.inclusive ? taxPaise : 0;
  const additionalTaxPaise = tax.inclusive ? 0 : taxPaise;
  return {
    sellingPaise,
    preDiscountTaxablePaise,
    discountPaise,
    taxablePaise,
    taxRateBps,
    taxInclusive: tax.inclusive,
    taxPaise,
    cgstPaise,
    sgstPaise,
    igstPaise: mode === "INTER_STATE" ? taxPaise : 0,
    includedTaxPaise,
    additionalTaxPaise,
    payablePaise: total([net, additionalTaxPaise]),
  };
}

export function calculateBill(
  items: BillingLineInput[],
  orderType: OrderDetails["orderType"],
  adjustments: Adjustments,
  policy: BillPolicy,
): Bill {
  if (!items.length)
    throw new BillingError(
      "EMPTY_ORDER",
      "Add a saved item before reviewing a bill.",
    );
  const { discount, packagingPaise, deliveryPaise } = adjustments;
  if (
    (orderType === "DINE_IN" && packagingPaise) ||
    (orderType !== "DELIVERY" && deliveryPaise)
  ) {
    throw new BillingError(
      "INVALID_CHARGE",
      "Packaging applies to takeaway or delivery. Delivery charges apply to delivery orders.",
    );
  }
  const mode = policy.issuer.taxMode;
  const values = items.map(({ unitPricePaise, quantity }) =>
    amount(BigInt(unitPricePaise) * BigInt(quantity)),
  );
  const merchandiseSubtotalPaise = total(values);
  const discountPaise =
    discount.kind === "PERCENTAGE"
      ? amount(
          halfUp(
            BigInt(merchandiseSubtotalPaise) * BigInt(discount.value),
            base,
          ),
        )
      : discount.value;
  if (discountPaise > merchandiseSubtotalPaise)
    throw new BillingError(
      "INVALID_DISCOUNT",
      "The discount cannot exceed the merchandise subtotal.",
    );

  const shares = allocate(values, discountPaise, merchandiseSubtotalPaise);
  const oddByRate = new Map<number, boolean>();
  const lines = items.map(({ taxRateBps, taxInclusive, ...item }, index) => {
    if (
      (taxRateBps === null && mode !== "UNREGISTERED") ||
      (taxRateBps && taxInclusive === null)
    ) {
      throw new BillingError(
        "TAX_CONFIGURATION",
        "An item has incomplete saved tax settings. Review its tax setup before billing.",
      );
    }
    return {
      ...item,
      ...taxLine(
        values[index],
        shares[index],
        { rateBps: taxRateBps ?? 0, inclusive: taxInclusive ?? false },
        mode,
        oddByRate,
      ),
    };
  });

  function charge(
    paise: number,
    tax: BillPolicy["packagingTax"],
    name: string,
  ) {
    if (!paise) return null;
    if (!tax)
      throw new BillingError(
        "CHARGE_TAX_UNSET",
        "Ask an Admin to configure tax treatment for the " + name + " charge.",
      );
    return taxLine(paise, 0, tax, mode, oddByRate);
  }

  const packaging = charge(packagingPaise, policy.packagingTax, "packaging");
  const delivery = charge(deliveryPaise, policy.deliveryTax, "delivery");
  const charges = [packaging, delivery].filter((line) => line !== null);
  const entries = [...lines, ...charges];
  const sum = (
    field: keyof Pick<
      ChargeLine,
      | "taxPaise"
      | "cgstPaise"
      | "sgstPaise"
      | "igstPaise"
      | "taxablePaise"
      | "preDiscountTaxablePaise"
      | "includedTaxPaise"
      | "additionalTaxPaise"
      | "payablePaise"
    >,
  ) => total(entries.map((entry) => entry[field]));
  const taxRates = new Map<
    number,
    TaxAmounts & { rateBps: number; taxablePaise: number }
  >();
  for (const entry of entries) {
    const row = taxRates.get(entry.taxRateBps) ?? {
      ...emptyTax,
      rateBps: entry.taxRateBps,
      taxablePaise: 0,
    };
    row.taxablePaise += entry.taxablePaise;
    row.taxPaise += entry.taxPaise;
    row.cgstPaise += entry.cgstPaise;
    row.sgstPaise += entry.sgstPaise;
    row.igstPaise += entry.igstPaise;
    taxRates.set(entry.taxRateBps, row);
  }

  const preRoundingPaise = sum("payablePaise");
  const rounding = policy.rounding;
  let grandTotalPaise = preRoundingPaise;
  if (rounding.mode !== "none") {
    const pending = BigInt(preRoundingPaise);
    const step = BigInt(rounding.incrementPaise);
    const units =
      rounding.mode === "nearest"
        ? halfUp(pending, step)
        : rounding.mode === "up"
          ? (pending + step - one) / step
          : pending / step;
    grandTotalPaise = amount(units * step);
  }
  return {
    lines,
    packaging,
    delivery,
    taxRates: [...taxRates.values()].sort((a, b) => a.rateBps - b.rateBps),
    totals: {
      merchandiseSubtotalPaise,
      preDiscountTaxablePaise: sum("preDiscountTaxablePaise"),
      discountPaise,
      taxablePaise: sum("taxablePaise"),
      includedTaxPaise: sum("includedTaxPaise"),
      additionalTaxPaise: sum("additionalTaxPaise"),
      taxPaise: sum("taxPaise"),
      cgstPaise: sum("cgstPaise"),
      sgstPaise: sum("sgstPaise"),
      igstPaise: sum("igstPaise"),
      chargeTaxPaise: total(charges.map((entry) => entry.taxPaise)),
      packagingPaise,
      deliveryPaise,
      preRoundingPaise,
      roundOffPaise: grandTotalPaise - preRoundingPaise,
      grandTotalPaise,
    },
  };
}

export function applyPayments(payablePaise: number, payments: PaymentInput[]) {
  const paid = payments.reduce(
    (sum, payment) => sum + BigInt(payment.amountPaise),
    zero,
  );
  if (paid !== BigInt(payablePaise)) {
    throw new BillingError(
      "PAYMENT_TOTAL",
      "The applied payments must exactly match the amount payable.",
    );
  }
  return payments.map((payment) => {
    if (payment.method !== "CASH")
      return { ...payment, cashTenderedPaise: null, changePaise: null };
    if (payment.cashTenderedPaise < payment.amountPaise)
      throw new BillingError(
        "CASH_TENDER",
        "Cash received must cover the cash allocation.",
      );
    return {
      ...payment,
      reference: null,
      changePaise: payment.cashTenderedPaise - payment.amountPaise,
    };
  });
}

export function invoiceYear(issuedAt: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    calendar: "gregory",
    year: "numeric",
    month: "numeric",
  }).formatToParts(issuedAt);
  const year = Number(parts.find(({ type }) => type === "year")?.value);
  const month = Number(parts.find(({ type }) => type === "month")?.value);
  return month < 4 ? year - 1 : year;
}

export function invoiceNumber(prefix: string, year: number, value: number) {
  if (value < 1 || value > 999_999)
    throw new BillingError(
      "INVOICE_NUMBERS_EXHAUSTED",
      "The invoice numbers for this financial year are exhausted.",
    );
  const short = (year: number) => String(year % 100).padStart(2, "0");
  return (
    prefix +
    "-" +
    short(year) +
    short(year + 1) +
    "-" +
    String(value).padStart(6, "0")
  );
}
