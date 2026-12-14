import { paymentMethods, type InvoiceDetail } from "../billing/model";
import { orderTypes } from "../orders/model";
import { generateTrendBuckets, resolveBucketMode } from "./date-range";
import type {
  CategorySalesRow,
  ItemSalesRow,
  OrderTypeBreakdownRow,
  PaymentBreakdownRow,
  SalesOverviewMetrics,
  TaxRateBreakdownRow,
  TrendBucket,
} from "./model";

export function toSafeInt(value: unknown, field = "metric"): number {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value))
      throw new Error(`Metric ${field} exceeded safe integer bounds.`);
    return value;
  }
  if (typeof value === "bigint") {
    const num = Number(value);
    if (!Number.isSafeInteger(num))
      throw new Error(`Metric ${field} exceeded safe integer bounds.`);
    return num;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    const num = Number(value.trim());
    if (!Number.isSafeInteger(num))
      throw new Error(`Metric ${field} exceeded safe integer bounds.`);
    return num;
  }
  if (value === null || value === undefined) return 0;
  throw new Error(`Invalid numeric aggregate for ${field}.`);
}

export function computeAverageBill(
  totalSalesPaise: number,
  completedOrders: number,
): number {
  if (completedOrders <= 0) return 0;
  return Math.round(totalSalesPaise / completedOrders);
}

export function shareBps(part: number, whole: number): number {
  if (whole <= 0 || part <= 0) return 0;
  return Number(
    (BigInt(part) * BigInt(10_000) + BigInt(whole) / BigInt(2)) / BigInt(whole),
  );
}

export function buildSalesTrend(
  startDate: string,
  endDate: string,
  rows: Array<{ key: string; salesPaise: number; orderCount: number }>,
): {
  bucketMode: ReturnType<typeof resolveBucketMode>;
  buckets: TrendBucket[];
} {
  const bucketMode = resolveBucketMode(startDate, endDate);
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const buckets = generateTrendBuckets(startDate, endDate).map(
    ({ key, label }) => {
      const hit = byKey.get(key);
      return {
        key,
        label,
        salesPaise: hit?.salesPaise ?? 0,
        orderCount: hit?.orderCount ?? 0,
      };
    },
  );
  return { bucketMode, buckets };
}

export function fillPaymentBreakdown(
  rows: Array<{
    method: (typeof paymentMethods)[number];
    amountPaise: number;
    recordCount: number;
    cashTenderedPaise: number;
    changePaise: number;
  }>,
): PaymentBreakdownRow[] {
  const byMethod = new Map(rows.map((row) => [row.method, row]));
  const total = rows.reduce((sum, row) => sum + row.amountPaise, 0);
  return paymentMethods.map((method) => {
    const row = byMethod.get(method);
    const amountPaise = row?.amountPaise ?? 0;
    return {
      method,
      amountPaise,
      recordCount: row?.recordCount ?? 0,
      cashTenderedPaise: row?.cashTenderedPaise ?? 0,
      changePaise: row?.changePaise ?? 0,
      percentageBps: shareBps(amountPaise, total),
    };
  });
}

export function fillOrderTypeBreakdown(
  rows: Array<{
    orderType: (typeof orderTypes)[number];
    orderCount: number;
    salesPaise: number;
  }>,
): OrderTypeBreakdownRow[] {
  const byType = new Map(rows.map((row) => [row.orderType, row]));
  const totalOrders = rows.reduce((sum, row) => sum + row.orderCount, 0);
  return orderTypes.map((orderType) => {
    const row = byType.get(orderType);
    const orderCount = row?.orderCount ?? 0;
    return {
      orderType,
      orderCount,
      salesPaise: row?.salesPaise ?? 0,
      percentageBps: shareBps(orderCount, totalOrders),
    };
  });
}

function localBusinessBucket(
  iso: string,
  timeZone: string,
  mode: "hour" | "day" | "month",
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "gregory",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  if (mode === "hour") return hour;
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  return mode === "day" ? date : date.slice(0, 7);
}

/** Pure in-memory equivalent of the SQL aggregators, used to cross-verify financial invariants. */
export function aggregateInvoicesForPeriod(
  invoices: InvoiceDetail[],
  options: {
    startDate: string;
    endDate: string;
    timeZone: string;
    cancelledOrders?: Array<{ subtotalPaise: number }>;
  },
): {
  overview: SalesOverviewMetrics;
  trend: TrendBucket[];
  payments: PaymentBreakdownRow[];
  items: ItemSalesRow[];
  categories: CategorySalesRow[];
  taxes: TaxRateBreakdownRow[];
} {
  const inRange = invoices.filter((invoice) => {
    const date = localBusinessBucket(invoice.issuedAt, options.timeZone, "day");
    return date >= options.startDate && date <= options.endDate;
  });

  const bucketMode = resolveBucketMode(options.startDate, options.endDate);
  const trendMap = new Map<
    string,
    { salesPaise: number; orderCount: number }
  >();
  const paymentMap = new Map<
    (typeof paymentMethods)[number],
    {
      amountPaise: number;
      recordCount: number;
      cashTenderedPaise: number;
      changePaise: number;
    }
  >();
  const itemMap = new Map<string, ItemSalesRow>();
  const categoryMap = new Map<
    string,
    {
      categoryId: string;
      categoryName: string;
      itemIds: Set<string>;
      quantitySold: number;
      taxablePaise: number;
      taxPaise: number;
      salesPaise: number;
    }
  >();
  const taxMap = new Map<string, TaxRateBreakdownRow>();

  let totalSalesPaise = 0;
  let preTaxSalesPaise = 0;
  let merchandiseTaxablePaise = 0;
  let taxPaise = 0;
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let includedTaxPaise = 0;
  let additionalTaxPaise = 0;
  let discountPaise = 0;
  let packagingPaise = 0;
  let deliveryPaise = 0;
  let roundOffPaise = 0;
  let collectionsPaise = 0;

  const chronological = [...inRange].sort(
    (a, b) => a.issuedAt.localeCompare(b.issuedAt) || a.id.localeCompare(b.id),
  );

  for (const invoice of chronological) {
    const t = invoice.snapshot.bill.totals;
    totalSalesPaise += invoice.grandTotalPaise;
    preTaxSalesPaise += t.taxablePaise;
    taxPaise += t.taxPaise;
    cgstPaise += t.cgstPaise;
    sgstPaise += t.sgstPaise;
    igstPaise += t.igstPaise;
    includedTaxPaise += t.includedTaxPaise;
    additionalTaxPaise += t.additionalTaxPaise;
    discountPaise += t.discountPaise;
    packagingPaise += t.packagingPaise;
    deliveryPaise += t.deliveryPaise;
    roundOffPaise += t.roundOffPaise;

    const bucketKey = localBusinessBucket(
      invoice.issuedAt,
      options.timeZone,
      bucketMode,
    );
    const bucket = trendMap.get(bucketKey) ?? { salesPaise: 0, orderCount: 0 };
    bucket.salesPaise += invoice.grandTotalPaise;
    bucket.orderCount += 1;
    trendMap.set(bucketKey, bucket);

    for (const payment of invoice.payments) {
      collectionsPaise += payment.amountPaise;
      const current = paymentMap.get(payment.method) ?? {
        amountPaise: 0,
        recordCount: 0,
        cashTenderedPaise: 0,
        changePaise: 0,
      };
      current.amountPaise += payment.amountPaise;
      current.recordCount += 1;
      current.cashTenderedPaise += payment.cashTenderedPaise ?? 0;
      current.changePaise += payment.changePaise ?? 0;
      paymentMap.set(payment.method, current);
    }

    for (const line of invoice.snapshot.bill.lines) {
      merchandiseTaxablePaise += line.taxablePaise;
      const existing = itemMap.get(line.menuItemId);
      if (existing) {
        existing.itemName = line.itemName;
        existing.itemCode = line.itemCode;
        existing.categoryId = line.categoryId;
        existing.categoryName = line.categoryName;
        existing.quantitySold += line.quantity;
        existing.sellingPaise += line.sellingPaise;
        existing.discountPaise += line.discountPaise;
        existing.taxablePaise += line.taxablePaise;
        existing.taxPaise += line.taxPaise;
        existing.salesPaise += line.payablePaise;
      } else {
        itemMap.set(line.menuItemId, {
          menuItemId: line.menuItemId,
          itemName: line.itemName,
          itemCode: line.itemCode,
          categoryId: line.categoryId,
          categoryName: line.categoryName,
          quantitySold: line.quantity,
          sellingPaise: line.sellingPaise,
          discountPaise: line.discountPaise,
          taxablePaise: line.taxablePaise,
          taxPaise: line.taxPaise,
          salesPaise: line.payablePaise,
        });
      }

      const cat = categoryMap.get(line.categoryId);
      if (cat) {
        cat.categoryName = line.categoryName;
        cat.itemIds.add(line.menuItemId);
        cat.quantitySold += line.quantity;
        cat.taxablePaise += line.taxablePaise;
        cat.taxPaise += line.taxPaise;
        cat.salesPaise += line.payablePaise;
      } else {
        categoryMap.set(line.categoryId, {
          categoryId: line.categoryId,
          categoryName: line.categoryName,
          itemIds: new Set([line.menuItemId]),
          quantitySold: line.quantity,
          taxablePaise: line.taxablePaise,
          taxPaise: line.taxPaise,
          salesPaise: line.payablePaise,
        });
      }
    }

    const taxMode = invoice.snapshot.issuer.taxMode;
    for (const rate of invoice.snapshot.bill.taxRates) {
      const key = `${taxMode}:${rate.rateBps}`;
      const bucketRow = taxMap.get(key) ?? {
        taxMode,
        rateBps: rate.rateBps,
        taxablePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        taxPaise: 0,
      };
      bucketRow.taxablePaise += rate.taxablePaise;
      bucketRow.cgstPaise += rate.cgstPaise;
      bucketRow.sgstPaise += rate.sgstPaise;
      bucketRow.igstPaise += rate.igstPaise;
      bucketRow.taxPaise += rate.taxPaise;
      taxMap.set(key, bucketRow);
    }
  }

  const cancelled = options.cancelledOrders ?? [];
  const cancelledSubtotalPaise = cancelled.reduce(
    (sum, order) => sum + order.subtotalPaise,
    0,
  );
  const completedOrders = inRange.length;

  const categoryRowsRaw = [...categoryMap.values()];
  const totalCategorySales = categoryRowsRaw.reduce(
    (sum, row) => sum + row.salesPaise,
    0,
  );

  return {
    overview: {
      totalSalesPaise,
      preTaxSalesPaise,
      merchandiseTaxablePaise,
      taxPaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      includedTaxPaise,
      additionalTaxPaise,
      discountPaise,
      packagingPaise,
      deliveryPaise,
      roundOffPaise,
      completedOrders,
      averageBillPaise: computeAverageBill(totalSalesPaise, completedOrders),
      collectionsPaise,
      cancelledOrders: cancelled.length,
      cancelledSubtotalPaise,
    },
    trend: buildSalesTrend(
      options.startDate,
      options.endDate,
      [...trendMap.entries()].map(([key, v]) => ({ key, ...v })),
    ).buckets,
    payments: fillPaymentBreakdown(
      [...paymentMap.entries()].map(([method, v]) => ({ method, ...v })),
    ),
    items: [...itemMap.values()].sort((a, b) => b.salesPaise - a.salesPaise),
    categories: categoryRowsRaw.map((row) => ({
      categoryId: row.categoryId,
      categoryName: row.categoryName,
      distinctItems: row.itemIds.size,
      quantitySold: row.quantitySold,
      taxablePaise: row.taxablePaise,
      taxPaise: row.taxPaise,
      salesPaise: row.salesPaise,
      percentageBps: shareBps(row.salesPaise, totalCategorySales),
    })),
    taxes: [...taxMap.values()].sort(
      (a, b) => a.taxMode.localeCompare(b.taxMode) || a.rateBps - b.rateBps,
    ),
  };
}
