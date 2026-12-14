import { z } from "zod";
import { paymentMethods, taxModes } from "../billing/model";
import { orderId, orderTypes } from "../orders/model";
import {
  isoDateSchema,
  validateDateBounds,
  type BucketMode,
} from "./date-range";

export const reportTypes = [
  "daily",
  "items",
  "categories",
  "payments",
  "taxes",
  "cancellations",
] as const;
export type ReportType = (typeof reportTypes)[number];

export const itemSortFields = [
  "quantitySold",
  "salesPaise",
  "itemName",
] as const;
export const categorySortFields = [
  "salesPaise",
  "quantitySold",
  "categoryName",
] as const;
export const sortOrders = ["asc", "desc"] as const;

const baseDateInput = {
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional(),
};

function validRange(value: { startDate?: string; endDate?: string }) {
  if (
    (value.startDate && !value.endDate) ||
    (!value.startDate && value.endDate)
  )
    return false;
  if (value.startDate && value.endDate)
    return validateDateBounds(value.startDate, value.endDate);
  return true;
}

export const dateRangeQuerySchema = z
  .strictObject(baseDateInput)
  .refine(validRange, "Choose a valid date range within 366 days.");

export const dailyReportQuerySchema = z
  .strictObject({
    ...baseDateInput,
    sortOrder: z.enum(sortOrders).default("desc"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(31),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export const itemReportQuerySchema = z
  .strictObject({
    ...baseDateInput,
    search: z.string().trim().max(120).default(""),
    categoryId: orderId.optional(),
    sortBy: z.enum(itemSortFields).default("salesPaise"),
    sortOrder: z.enum(sortOrders).default("desc"),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export const categoryReportQuerySchema = z
  .strictObject({
    ...baseDateInput,
    sortBy: z.enum(categorySortFields).default("salesPaise"),
    sortOrder: z.enum(sortOrders).default("desc"),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export const paymentReportQuerySchema = z
  .strictObject({
    ...baseDateInput,
    paymentMethod: z.enum(paymentMethods).optional(),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export const cancellationReportQuerySchema = z
  .strictObject({
    ...baseDateInput,
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export const exportReportQuerySchema = z
  .strictObject({
    type: z.enum(reportTypes),
    ...baseDateInput,
    search: z.string().trim().max(120).default(""),
    categoryId: orderId.optional(),
    paymentMethod: z.enum(paymentMethods).optional(),
    sortBy: z.enum([...itemSortFields, ...categorySortFields]).optional(),
    sortOrder: z.enum(sortOrders).default("desc"),
  })
  .refine(validRange, "Choose a valid date range within 366 days.");

export type PeriodMetadata = {
  startDate: string;
  endDate: string;
  timezone: string;
  bucketMode: BucketMode;
  previousPeriod: { startDate: string; endDate: string };
};

export type SalesOverviewMetrics = {
  totalSalesPaise: number;
  preTaxSalesPaise: number;
  merchandiseTaxablePaise: number;
  taxPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  includedTaxPaise: number;
  additionalTaxPaise: number;
  discountPaise: number;
  packagingPaise: number;
  deliveryPaise: number;
  roundOffPaise: number;
  completedOrders: number;
  averageBillPaise: number;
  collectionsPaise: number;
  cancelledOrders: number;
  cancelledSubtotalPaise: number;
};

export type TrendBucket = {
  key: string;
  label: string;
  salesPaise: number;
  orderCount: number;
};

export type PaymentBreakdownRow = {
  method: (typeof paymentMethods)[number];
  amountPaise: number;
  recordCount: number;
  cashTenderedPaise: number;
  changePaise: number;
  percentageBps: number;
};

export type OrderTypeBreakdownRow = {
  orderType: (typeof orderTypes)[number];
  orderCount: number;
  salesPaise: number;
  percentageBps: number;
};

export type TopItemRow = {
  menuItemId: string;
  itemName: string;
  itemCode: string;
  categoryName: string;
  quantitySold: number;
  taxablePaise: number;
  taxPaise: number;
  salesPaise: number;
};

export type RecentTransactionRow = {
  invoiceId: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  orderType: (typeof orderTypes)[number];
  issuedAt: string;
  grandTotalPaise: number;
  methods: Array<(typeof paymentMethods)[number]>;
  settledByName: string;
};

export type OpenOrdersSnapshot = {
  count: number;
  subtotalPaise: number;
  oldestCreatedAt: string | null;
};

export type DashboardData = {
  period: PeriodMetadata;
  kpis: SalesOverviewMetrics & {
    previous: {
      totalSalesPaise: number;
      completedOrders: number;
      averageBillPaise: number;
      isFullPriorDayComparison: boolean;
    };
  };
  trend: {
    bucketMode: BucketMode;
    buckets: TrendBucket[];
  };
  paymentBreakdown: PaymentBreakdownRow[];
  orderTypeBreakdown: OrderTypeBreakdownRow[];
  topItems: TopItemRow[];
  recentTransactions: RecentTransactionRow[];
  openOrders: OpenOrdersSnapshot;
};

export type DailySalesRow = {
  businessDate: string;
  completedOrders: number;
  preTaxSalesPaise: number;
  discountPaise: number;
  taxPaise: number;
  packagingPaise: number;
  deliveryPaise: number;
  roundOffPaise: number;
  totalSalesPaise: number;
  averageBillPaise: number;
};

export type SalesReportResponse = {
  period: PeriodMetadata;
  overview: SalesOverviewMetrics;
  trend: { bucketMode: BucketMode; buckets: TrendBucket[] };
  rows: DailySalesRow[];
  page: number;
  pageSize: number;
  total: number;
};

export type ItemSalesRow = {
  menuItemId: string;
  itemName: string;
  itemCode: string;
  categoryId: string;
  categoryName: string;
  quantitySold: number;
  sellingPaise: number;
  discountPaise: number;
  taxablePaise: number;
  taxPaise: number;
  salesPaise: number;
};

export type ItemReportResponse = {
  period: PeriodMetadata;
  rows: ItemSalesRow[];
  categories: Array<{ categoryId: string; categoryName: string }>;
  totals: {
    quantitySold: number;
    discountPaise: number;
    taxablePaise: number;
    taxPaise: number;
    salesPaise: number;
  };
  page: number;
  pageSize: number;
  total: number;
};

export type CategorySalesRow = {
  categoryId: string;
  categoryName: string;
  distinctItems: number;
  quantitySold: number;
  taxablePaise: number;
  taxPaise: number;
  salesPaise: number;
  percentageBps: number;
};

export type CategoryReportResponse = {
  period: PeriodMetadata;
  rows: CategorySalesRow[];
  totals: {
    quantitySold: number;
    taxablePaise: number;
    taxPaise: number;
    salesPaise: number;
  };
};

export type PaymentTransactionRow = {
  id: string;
  recordedAt: string;
  invoiceId: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  method: (typeof paymentMethods)[number];
  amountPaise: number;
  cashTenderedPaise: number | null;
  changePaise: number | null;
  reference: string | null;
  recordedByName: string | null;
};

export type PaymentReportResponse = {
  period: PeriodMetadata;
  summary: PaymentBreakdownRow[];
  totalCollectionsPaise: number;
  totalRecordCount: number;
  distinctPaidOrders: number;
  rows: PaymentTransactionRow[];
  page: number;
  pageSize: number;
  total: number;
};

export type TaxRateBreakdownRow = {
  taxMode: (typeof taxModes)[number];
  rateBps: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
};

export type DiscountSummaryMetrics = {
  totalDiscountPaise: number;
  discountedOrders: number;
  completedOrders: number;
  averageDiscountPaise: number;
  eligibleMerchandiseSubtotalPaise: number;
  discountRateBps: number;
  byKind: {
    FIXED: { count: number; discountPaise: number };
    PERCENTAGE: { count: number; discountPaise: number };
  };
};

export type TaxReportResponse = {
  period: PeriodMetadata;
  rows: TaxRateBreakdownRow[];
  totals: {
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    taxPaise: number;
    includedTaxPaise: number;
    additionalTaxPaise: number;
  };
  discounts: DiscountSummaryMetrics;
};

export type CancellationRecordRow = {
  id: string;
  orderNumber: string;
  orderType: (typeof orderTypes)[number];
  subtotalPaise: number;
  cancelledAt: string;
  cancellationReason: string;
  cancellerName: string | null;
};

export type CancellationReportResponse = {
  period: PeriodMetadata;
  summary: {
    cancelledOrders: number;
    cancelledSubtotalPaise: number;
  };
  rows: CancellationRecordRow[];
  page: number;
  pageSize: number;
  total: number;
};
