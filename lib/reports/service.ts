import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  invoices,
  orders,
  payments,
  profiles,
  restaurantSettings,
} from "@/db/schema";
import { getDb } from "@/drizzle/db";
import type { paymentMethods } from "@/lib/billing/model";
import type { orderTypes } from "@/lib/orders/model";
import {
  buildSalesTrend,
  computeAverageBill,
  fillOrderTypeBreakdown,
  fillPaymentBreakdown,
  shareBps,
  toSafeInt,
} from "./aggregate";
import {
  businessToday,
  previousEquivalentRange,
  resolveBucketMode,
} from "./date-range";
import type {
  CancellationReportResponse,
  CategoryReportResponse,
  DailySalesRow,
  DashboardData,
  ItemReportResponse,
  PaymentReportResponse,
  PeriodMetadata,
  SalesOverviewMetrics,
  SalesReportResponse,
  TaxReportResponse,
} from "./model";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

const readOnlyTx = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;

async function resolveContext(
  tx: Tx,
  input: { startDate?: string; endDate?: string },
) {
  const [settings] = await tx
    .select({ timezone: restaurantSettings.timezone })
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  const timezone = settings?.timezone ?? "Asia/Kolkata";
  const today = businessToday(timezone);
  const startDate = input.startDate ?? today;
  const endDate = input.endDate ?? today;
  const period: PeriodMetadata = {
    startDate,
    endDate,
    timezone,
    bucketMode: resolveBucketMode(startDate, endDate),
    previousPeriod: previousEquivalentRange(startDate, endDate),
  };
  return { timezone, today, period };
}

function boundaries(startDate: string, endDate: string, timezone: string) {
  return {
    start: sql`(${startDate}::date::timestamp at time zone ${timezone})`,
    end: sql`((${endDate}::date + 1)::timestamp at time zone ${timezone})`,
  };
}

async function queryOverview(
  tx: Tx,
  startDate: string,
  endDate: string,
  timezone: string,
): Promise<SalesOverviewMetrics> {
  const { start, end } = boundaries(startDate, endDate, timezone);

  const [overview] = await tx.execute<{
    completed_orders: string;
    total_sales_paise: string;
    pre_tax_sales_paise: string;
    tax_paise: string;
    cgst_paise: string;
    sgst_paise: string;
    igst_paise: string;
    included_tax_paise: string;
    additional_tax_paise: string;
    discount_paise: string;
    packaging_paise: string;
    delivery_paise: string;
    round_off_paise: string;
    merchandise_taxable_paise: string;
    collections_paise: string;
    cancelled_orders: string;
    cancelled_subtotal_paise: string;
  }>(sql`
    with invoice_totals as (
    select
      count(*)::bigint as completed_orders,
      coalesce(sum(grand_total_paise), 0)::bigint as total_sales_paise,
      coalesce(sum((snapshot #>> '{bill,totals,taxablePaise}')::bigint), 0)::bigint as pre_tax_sales_paise,
      coalesce(sum((snapshot #>> '{bill,totals,taxPaise}')::bigint), 0)::bigint as tax_paise,
      coalesce(sum((snapshot #>> '{bill,totals,cgstPaise}')::bigint), 0)::bigint as cgst_paise,
      coalesce(sum((snapshot #>> '{bill,totals,sgstPaise}')::bigint), 0)::bigint as sgst_paise,
      coalesce(sum((snapshot #>> '{bill,totals,igstPaise}')::bigint), 0)::bigint as igst_paise,
      coalesce(sum((snapshot #>> '{bill,totals,includedTaxPaise}')::bigint), 0)::bigint as included_tax_paise,
      coalesce(sum((snapshot #>> '{bill,totals,additionalTaxPaise}')::bigint), 0)::bigint as additional_tax_paise,
      coalesce(sum((snapshot #>> '{bill,totals,discountPaise}')::bigint), 0)::bigint as discount_paise,
      coalesce(sum((snapshot #>> '{bill,totals,packagingPaise}')::bigint), 0)::bigint as packaging_paise,
      coalesce(sum((snapshot #>> '{bill,totals,deliveryPaise}')::bigint), 0)::bigint as delivery_paise,
      coalesce(sum((snapshot #>> '{bill,totals,roundOffPaise}')::bigint), 0)::bigint as round_off_paise
    from public.invoices
    where issued_at >= ${start} and issued_at < ${end}
    ), merchandise_totals as (
    select coalesce(sum((line ->> 'taxablePaise')::bigint), 0)::bigint as merchandise_taxable_paise
    from public.invoices i
    cross join lateral jsonb_array_elements(i.snapshot #> '{bill,lines}') as line
    where i.issued_at >= ${start} and i.issued_at < ${end}
    ), payment_totals as (
    select coalesce(sum(amount_paise), 0)::bigint as collections_paise
    from public.payments
    where recorded_at >= ${start} and recorded_at < ${end}
    ), cancellation_totals as (
    select
      count(*)::bigint as cancelled_orders,
      coalesce(sum(subtotal_paise), 0)::bigint as cancelled_subtotal_paise
    from public.orders
    where status = 'CANCELLED' and cancelled_at >= ${start} and cancelled_at < ${end}
    )
    -- Each CTE has one row. Combine the totals only after aggregating.
    select *
    from invoice_totals
    cross join merchandise_totals
    cross join payment_totals
    cross join cancellation_totals
  `);

  const completedOrders = toSafeInt(
    overview?.completed_orders,
    "completedOrders",
  );
  const totalSalesPaise = toSafeInt(
    overview?.total_sales_paise,
    "totalSalesPaise",
  );

  return {
    totalSalesPaise,
    preTaxSalesPaise: toSafeInt(
      overview?.pre_tax_sales_paise,
      "preTaxSalesPaise",
    ),
    merchandiseTaxablePaise: toSafeInt(
      overview?.merchandise_taxable_paise,
      "merchandiseTaxablePaise",
    ),
    taxPaise: toSafeInt(overview?.tax_paise, "taxPaise"),
    cgstPaise: toSafeInt(overview?.cgst_paise, "cgstPaise"),
    sgstPaise: toSafeInt(overview?.sgst_paise, "sgstPaise"),
    igstPaise: toSafeInt(overview?.igst_paise, "igstPaise"),
    includedTaxPaise: toSafeInt(
      overview?.included_tax_paise,
      "includedTaxPaise",
    ),
    additionalTaxPaise: toSafeInt(
      overview?.additional_tax_paise,
      "additionalTaxPaise",
    ),
    discountPaise: toSafeInt(overview?.discount_paise, "discountPaise"),
    packagingPaise: toSafeInt(overview?.packaging_paise, "packagingPaise"),
    deliveryPaise: toSafeInt(overview?.delivery_paise, "deliveryPaise"),
    roundOffPaise: toSafeInt(overview?.round_off_paise, "roundOffPaise"),
    completedOrders,
    averageBillPaise: computeAverageBill(totalSalesPaise, completedOrders),
    collectionsPaise: toSafeInt(
      overview?.collections_paise,
      "collectionsPaise",
    ),
    cancelledOrders: toSafeInt(overview?.cancelled_orders, "cancelledOrders"),
    cancelledSubtotalPaise: toSafeInt(
      overview?.cancelled_subtotal_paise,
      "cancelledSubtotalPaise",
    ),
  };
}

async function queryTrend(
  tx: Tx,
  startDate: string,
  endDate: string,
  timezone: string,
) {
  const { start, end } = boundaries(startDate, endDate, timezone);
  const mode = resolveBucketMode(startDate, endDate);
  const keyExpr =
    mode === "hour"
      ? sql`to_char(issued_at at time zone ${timezone}, 'HH24')`
      : mode === "day"
        ? sql`to_char((issued_at at time zone ${timezone})::date, 'YYYY-MM-DD')`
        : sql`to_char((issued_at at time zone ${timezone})::date, 'YYYY-MM')`;

  const rows = await tx.execute<{
    bucket_key: string;
    sales_paise: string;
    order_count: string;
  }>(sql`
    select
      ${keyExpr} as bucket_key,
      coalesce(sum(grand_total_paise), 0)::bigint as sales_paise,
      count(*)::bigint as order_count
    from public.invoices
    where issued_at >= ${start} and issued_at < ${end}
    group by bucket_key
    order by bucket_key asc
  `);

  return buildSalesTrend(
    startDate,
    endDate,
    rows.map((row) => ({
      key: row.bucket_key,
      salesPaise: toSafeInt(row.sales_paise, "trendSales"),
      orderCount: toSafeInt(row.order_count, "trendCount"),
    })),
  );
}

async function queryPaymentSummary(
  tx: Tx,
  startDate: string,
  endDate: string,
  timezone: string,
  method?: (typeof paymentMethods)[number],
) {
  const { start, end } = boundaries(startDate, endDate, timezone);
  const rows = await tx.execute<{
    method: (typeof paymentMethods)[number];
    amount_paise: string;
    record_count: string;
    cash_tendered_paise: string;
    change_paise: string;
  }>(sql`
    select
      method::text as method,
      coalesce(sum(amount_paise), 0)::bigint as amount_paise,
      count(*)::bigint as record_count,
      coalesce(sum(coalesce(cash_tendered_paise, 0)), 0)::bigint as cash_tendered_paise,
      coalesce(sum(coalesce(change_paise, 0)), 0)::bigint as change_paise
    from public.payments
    where recorded_at >= ${start} and recorded_at < ${end}
      ${method ? sql`and method = ${method}::public.payment_method` : sql.empty()}
    group by method
  `);

  const summary = fillPaymentBreakdown(
    rows.map((row) => ({
      method: row.method,
      amountPaise: toSafeInt(row.amount_paise, "paymentAmount"),
      recordCount: toSafeInt(row.record_count, "paymentCount"),
      cashTenderedPaise: toSafeInt(row.cash_tendered_paise, "cashTendered"),
      changePaise: toSafeInt(row.change_paise, "changePaise"),
    })),
  );
  return method ? summary.filter((row) => row.method === method) : summary;
}

export async function getBusinessClock(): Promise<{
  timezone: string;
  today: string;
}> {
  const [settings] = await getDb()
    .select({ timezone: restaurantSettings.timezone })
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  const timezone = settings?.timezone ?? "Asia/Kolkata";
  return { timezone, today: businessToday(timezone) };
}

export function getDashboardData(input: {
  startDate?: string;
  endDate?: string;
}): Promise<DashboardData> {
  return getDb().transaction(async (tx) => {
    const { timezone, today, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const prev = period.previousPeriod;
    const prevBounds = boundaries(prev.startDate, prev.endDate, timezone);

    const kpis = await queryOverview(
      tx,
      period.startDate,
      period.endDate,
      timezone,
    );
    const [prevInv] = await tx.execute<{
      completed_orders: string;
      total_sales_paise: string;
    }>(sql`
      select
        count(*)::bigint as completed_orders,
        coalesce(sum(grand_total_paise), 0)::bigint as total_sales_paise
      from public.invoices
      where issued_at >= ${prevBounds.start} and issued_at < ${prevBounds.end}
    `);
    const prevCompleted = toSafeInt(prevInv?.completed_orders, "prevCompleted");
    const prevSales = toSafeInt(prevInv?.total_sales_paise, "prevSales");

    const trend = await queryTrend(
      tx,
      period.startDate,
      period.endDate,
      timezone,
    );
    const paymentBreakdown = await queryPaymentSummary(
      tx,
      period.startDate,
      period.endDate,
      timezone,
    );

    const orderTypeRows = await tx.execute<{
      order_type: (typeof orderTypes)[number];
      order_count: string;
      sales_paise: string;
    }>(sql`
      select
        snapshot #>> '{order,type}' as order_type,
        count(*)::bigint as order_count,
        coalesce(sum(grand_total_paise), 0)::bigint as sales_paise
      from public.invoices
      where issued_at >= ${start} and issued_at < ${end}
      group by order_type
    `);

    const topItemRows = await tx.execute<{
      menu_item_id: string;
      item_name: string;
      item_code: string;
      category_name: string;
      quantity_sold: string;
      taxable_paise: string;
      tax_paise: string;
      sales_paise: string;
    }>(sql`
      with line_rows as (
        select
          i.id as invoice_id,
          i.issued_at,
          line ->> 'menuItemId' as menu_item_id,
          line ->> 'itemName' as item_name,
          line ->> 'itemCode' as item_code,
          line ->> 'categoryName' as category_name,
          (line ->> 'quantity')::bigint as quantity,
          (line ->> 'taxablePaise')::bigint as taxable_paise,
          (line ->> 'taxPaise')::bigint as tax_paise,
          (line ->> 'payablePaise')::bigint as payable_paise
        from public.invoices i
        cross join lateral jsonb_array_elements(i.snapshot #> '{bill,lines}') as line
        where i.issued_at >= ${start} and i.issued_at < ${end}
      )
      select
        menu_item_id,
        (array_agg(item_name order by issued_at desc, invoice_id desc))[1] as item_name,
        (array_agg(item_code order by issued_at desc, invoice_id desc))[1] as item_code,
        (array_agg(category_name order by issued_at desc, invoice_id desc))[1] as category_name,
        coalesce(sum(quantity), 0)::bigint as quantity_sold,
        coalesce(sum(taxable_paise), 0)::bigint as taxable_paise,
        coalesce(sum(tax_paise), 0)::bigint as tax_paise,
        coalesce(sum(payable_paise), 0)::bigint as sales_paise
      from line_rows
      group by menu_item_id
      order by quantity_sold desc, sales_paise desc, item_name asc
      limit 8
    `);

    const recentRows = await tx.execute<{
      invoice_id: string;
      invoice_number: string;
      order_id: string;
      order_number: string;
      order_type: (typeof orderTypes)[number];
      issued_at: Date | string;
      grand_total_paise: number;
      settled_by_name: string;
      methods: Array<(typeof paymentMethods)[number]> | null;
    }>(sql`
      select
        i.id as invoice_id,
        i.invoice_number,
        i.order_id,
        i.snapshot #>> '{order,number}' as order_number,
        i.snapshot #>> '{order,type}' as order_type,
        i.issued_at,
        i.grand_total_paise,
        i.snapshot ->> 'settledByName' as settled_by_name,
        array(
          select p.method::text
          from public.payments p
          where p.invoice_id = i.id
          order by p.position asc
        ) as methods
      from public.invoices i
      where i.issued_at >= ${start} and i.issued_at < ${end}
      order by i.issued_at desc, i.id desc
      limit 8
    `);

    const [openRow] = await tx.execute<{
      count: string;
      subtotal_paise: string;
      oldest_created_at: Date | string | null;
    }>(sql`
      select
        count(*)::bigint as count,
        coalesce(sum(subtotal_paise), 0)::bigint as subtotal_paise,
        min(created_at) as oldest_created_at
      from public.orders
      where status = 'OPEN'
    `);

    return {
      period,
      kpis: {
        ...kpis,
        previous: {
          totalSalesPaise: prevSales,
          completedOrders: prevCompleted,
          averageBillPaise: computeAverageBill(prevSales, prevCompleted),
          isFullPriorDayComparison:
            period.startDate === today && period.endDate === today,
        },
      },
      trend,
      paymentBreakdown,
      orderTypeBreakdown: fillOrderTypeBreakdown(
        orderTypeRows.map((row) => ({
          orderType: row.order_type,
          orderCount: toSafeInt(row.order_count, "orderTypeCount"),
          salesPaise: toSafeInt(row.sales_paise, "orderTypeSales"),
        })),
      ),
      topItems: topItemRows.map((row) => ({
        menuItemId: row.menu_item_id,
        itemName: row.item_name,
        itemCode: row.item_code,
        categoryName: row.category_name,
        quantitySold: toSafeInt(row.quantity_sold, "topItemQty"),
        taxablePaise: toSafeInt(row.taxable_paise, "topItemTaxable"),
        taxPaise: toSafeInt(row.tax_paise, "topItemTax"),
        salesPaise: toSafeInt(row.sales_paise, "topItemSales"),
      })),
      recentTransactions: recentRows.map((row) => ({
        invoiceId: row.invoice_id,
        invoiceNumber: row.invoice_number,
        orderId: row.order_id,
        orderNumber: row.order_number,
        orderType: row.order_type,
        issuedAt: new Date(row.issued_at).toISOString(),
        grandTotalPaise: row.grand_total_paise,
        methods: row.methods ?? [],
        settledByName: row.settled_by_name,
      })),
      openOrders: {
        count: toSafeInt(openRow?.count, "openOrdersCount"),
        subtotalPaise: toSafeInt(openRow?.subtotal_paise, "openOrdersSubtotal"),
        oldestCreatedAt: openRow?.oldest_created_at
          ? new Date(openRow.oldest_created_at).toISOString()
          : null,
      },
    };
  }, readOnlyTx);
}

export function getSalesReport(input: {
  startDate?: string;
  endDate?: string;
  sortOrder: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<SalesReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const overview = await queryOverview(
      tx,
      period.startDate,
      period.endDate,
      timezone,
    );
    const trend = await queryTrend(
      tx,
      period.startDate,
      period.endDate,
      timezone,
    );

    const orderDir = input.sortOrder === "asc" ? sql`asc` : sql`desc`;
    const offset = (input.page - 1) * input.pageSize;

    const [totalRow] = await tx.execute<{ total: string }>(sql`
      select count(distinct ((issued_at at time zone ${timezone})::date))::bigint as total
      from public.invoices
      where issued_at >= ${start} and issued_at < ${end}
    `);

    const dailyRows = await tx.execute<{
      business_date: string;
      completed_orders: string;
      pre_tax_sales_paise: string;
      discount_paise: string;
      tax_paise: string;
      packaging_paise: string;
      delivery_paise: string;
      round_off_paise: string;
      total_sales_paise: string;
    }>(sql`
      select
        to_char((issued_at at time zone ${timezone})::date, 'YYYY-MM-DD') as business_date,
        count(*)::bigint as completed_orders,
        coalesce(sum((snapshot #>> '{bill,totals,taxablePaise}')::bigint), 0)::bigint as pre_tax_sales_paise,
        coalesce(sum((snapshot #>> '{bill,totals,discountPaise}')::bigint), 0)::bigint as discount_paise,
        coalesce(sum((snapshot #>> '{bill,totals,taxPaise}')::bigint), 0)::bigint as tax_paise,
        coalesce(sum((snapshot #>> '{bill,totals,packagingPaise}')::bigint), 0)::bigint as packaging_paise,
        coalesce(sum((snapshot #>> '{bill,totals,deliveryPaise}')::bigint), 0)::bigint as delivery_paise,
        coalesce(sum((snapshot #>> '{bill,totals,roundOffPaise}')::bigint), 0)::bigint as round_off_paise,
        coalesce(sum(grand_total_paise), 0)::bigint as total_sales_paise
      from public.invoices
      where issued_at >= ${start} and issued_at < ${end}
      group by business_date
      order by business_date ${orderDir}
      limit ${input.pageSize} offset ${offset}
    `);

    const rows: DailySalesRow[] = dailyRows.map((row) => {
      const completedOrders = toSafeInt(row.completed_orders, "dailyCompleted");
      const totalSalesPaise = toSafeInt(row.total_sales_paise, "dailyTotal");
      return {
        businessDate: row.business_date,
        completedOrders,
        preTaxSalesPaise: toSafeInt(row.pre_tax_sales_paise, "dailyPreTax"),
        discountPaise: toSafeInt(row.discount_paise, "dailyDiscount"),
        taxPaise: toSafeInt(row.tax_paise, "dailyTax"),
        packagingPaise: toSafeInt(row.packaging_paise, "dailyPackaging"),
        deliveryPaise: toSafeInt(row.delivery_paise, "dailyDelivery"),
        roundOffPaise: toSafeInt(row.round_off_paise, "dailyRoundOff"),
        totalSalesPaise,
        averageBillPaise: computeAverageBill(totalSalesPaise, completedOrders),
      };
    });

    return {
      period,
      overview,
      trend,
      rows,
      page: input.page,
      pageSize: input.pageSize,
      total: toSafeInt(totalRow?.total, "dailyCount"),
    };
  }, readOnlyTx);
}

export function getItemSalesReport(input: {
  startDate?: string;
  endDate?: string;
  search: string;
  categoryId?: string;
  sortBy: "quantitySold" | "salesPaise" | "itemName";
  sortOrder: "asc" | "desc";
  page: number;
  pageSize: number;
}): Promise<ItemReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const search = input.search
      ? "%" + input.search.replace(/[\\%_]/g, "\\$&") + "%"
      : null;
    const categoryId = input.categoryId ?? null;
    const dir = input.sortOrder === "asc" ? sql`asc` : sql`desc`;
    const sortExpr =
      input.sortBy === "quantitySold"
        ? sql`quantity_sold ${dir}, sales_paise desc, item_name asc`
        : input.sortBy === "itemName"
          ? sql`item_name ${dir}, sales_paise desc`
          : sql`sales_paise ${dir}, quantity_sold desc, item_name asc`;
    const offset = (input.page - 1) * input.pageSize;

    const filterClause = sql`
      where (${search}::text is null or item_name ilike ${search} or item_code ilike ${search})
        and (${categoryId}::text is null or category_id = ${categoryId})
    `;

    const groupedCte = sql`
      with line_rows as (
        select
          i.id as invoice_id,
          i.issued_at,
          line ->> 'menuItemId' as menu_item_id,
          line ->> 'itemName' as item_name,
          line ->> 'itemCode' as item_code,
          line ->> 'categoryId' as category_id,
          line ->> 'categoryName' as category_name,
          (line ->> 'quantity')::bigint as quantity,
          (line ->> 'sellingPaise')::bigint as selling_paise,
          (line ->> 'discountPaise')::bigint as discount_paise,
          (line ->> 'taxablePaise')::bigint as taxable_paise,
          (line ->> 'taxPaise')::bigint as tax_paise,
          (line ->> 'payablePaise')::bigint as payable_paise
        from public.invoices i
        cross join lateral jsonb_array_elements(i.snapshot #> '{bill,lines}') as line
        where i.issued_at >= ${start} and i.issued_at < ${end}
      ),
      grouped as (
        select
          menu_item_id,
          (array_agg(item_name order by issued_at desc, invoice_id desc))[1] as item_name,
          (array_agg(item_code order by issued_at desc, invoice_id desc))[1] as item_code,
          (array_agg(category_id order by issued_at desc, invoice_id desc))[1] as category_id,
          (array_agg(category_name order by issued_at desc, invoice_id desc))[1] as category_name,
          coalesce(sum(quantity), 0)::bigint as quantity_sold,
          coalesce(sum(selling_paise), 0)::bigint as selling_paise,
          coalesce(sum(discount_paise), 0)::bigint as discount_paise,
          coalesce(sum(taxable_paise), 0)::bigint as taxable_paise,
          coalesce(sum(tax_paise), 0)::bigint as tax_paise,
          coalesce(sum(payable_paise), 0)::bigint as sales_paise
        from line_rows
        group by menu_item_id
      )
    `;

    const [agg] = await tx.execute<{
      total: string;
      quantity_sold: string;
      discount_paise: string;
      taxable_paise: string;
      tax_paise: string;
      sales_paise: string;
    }>(sql`
      ${groupedCte}
      select
        count(*)::bigint as total,
        coalesce(sum(quantity_sold), 0)::bigint as quantity_sold,
        coalesce(sum(discount_paise), 0)::bigint as discount_paise,
        coalesce(sum(taxable_paise), 0)::bigint as taxable_paise,
        coalesce(sum(tax_paise), 0)::bigint as tax_paise,
        coalesce(sum(sales_paise), 0)::bigint as sales_paise
      from grouped
      ${filterClause}
    `);

    const rows = await tx.execute<{
      menu_item_id: string;
      item_name: string;
      item_code: string;
      category_id: string;
      category_name: string;
      quantity_sold: string;
      selling_paise: string;
      discount_paise: string;
      taxable_paise: string;
      tax_paise: string;
      sales_paise: string;
    }>(sql`
      ${groupedCte}
      select * from grouped
      ${filterClause}
      order by ${sortExpr}
      limit ${input.pageSize} offset ${offset}
    `);

    const categoryOptions = await tx.execute<{
      category_id: string;
      category_name: string;
    }>(sql`
      with line_rows as (
        select
          i.id as invoice_id,
          i.issued_at,
          line ->> 'categoryId' as category_id,
          line ->> 'categoryName' as category_name
        from public.invoices i
        cross join lateral jsonb_array_elements(i.snapshot #> '{bill,lines}') as line
        where i.issued_at >= ${start} and i.issued_at < ${end}
      )
      select
        category_id,
        (array_agg(category_name order by issued_at desc, invoice_id desc))[1] as category_name
      from line_rows
      group by category_id
      order by category_name asc
    `);

    return {
      period,
      rows: rows.map((row) => ({
        menuItemId: row.menu_item_id,
        itemName: row.item_name,
        itemCode: row.item_code,
        categoryId: row.category_id,
        categoryName: row.category_name,
        quantitySold: toSafeInt(row.quantity_sold, "itemQty"),
        sellingPaise: toSafeInt(row.selling_paise, "itemSelling"),
        discountPaise: toSafeInt(row.discount_paise, "itemDiscount"),
        taxablePaise: toSafeInt(row.taxable_paise, "itemTaxable"),
        taxPaise: toSafeInt(row.tax_paise, "itemTax"),
        salesPaise: toSafeInt(row.sales_paise, "itemSales"),
      })),
      categories: categoryOptions.map((row) => ({
        categoryId: row.category_id,
        categoryName: row.category_name,
      })),
      totals: {
        quantitySold: toSafeInt(agg?.quantity_sold, "itemTotalQty"),
        discountPaise: toSafeInt(agg?.discount_paise, "itemTotalDiscount"),
        taxablePaise: toSafeInt(agg?.taxable_paise, "itemTotalTaxable"),
        taxPaise: toSafeInt(agg?.tax_paise, "itemTotalTax"),
        salesPaise: toSafeInt(agg?.sales_paise, "itemTotalSales"),
      },
      page: input.page,
      pageSize: input.pageSize,
      total: toSafeInt(agg?.total, "itemTotalCount"),
    };
  }, readOnlyTx);
}

export function getCategorySalesReport(input: {
  startDate?: string;
  endDate?: string;
  sortBy: "salesPaise" | "quantitySold" | "categoryName";
  sortOrder: "asc" | "desc";
}): Promise<CategoryReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const dir = input.sortOrder === "asc" ? sql`asc` : sql`desc`;
    const sortExpr =
      input.sortBy === "quantitySold"
        ? sql`quantity_sold ${dir}, sales_paise desc, category_name asc`
        : input.sortBy === "categoryName"
          ? sql`category_name ${dir}, sales_paise desc`
          : sql`sales_paise ${dir}, quantity_sold desc, category_name asc`;

    const raw = await tx.execute<{
      category_id: string;
      category_name: string;
      distinct_items: string;
      quantity_sold: string;
      taxable_paise: string;
      tax_paise: string;
      sales_paise: string;
    }>(sql`
      with line_rows as (
        select
          i.id as invoice_id,
          i.issued_at,
          line ->> 'categoryId' as category_id,
          line ->> 'categoryName' as category_name,
          line ->> 'menuItemId' as menu_item_id,
          (line ->> 'quantity')::bigint as quantity,
          (line ->> 'taxablePaise')::bigint as taxable_paise,
          (line ->> 'taxPaise')::bigint as tax_paise,
          (line ->> 'payablePaise')::bigint as payable_paise
        from public.invoices i
        cross join lateral jsonb_array_elements(i.snapshot #> '{bill,lines}') as line
        where i.issued_at >= ${start} and i.issued_at < ${end}
      ),
      grouped as (
        select
          category_id,
          (array_agg(category_name order by issued_at desc, invoice_id desc))[1] as category_name,
          count(distinct menu_item_id)::bigint as distinct_items,
          coalesce(sum(quantity), 0)::bigint as quantity_sold,
          coalesce(sum(taxable_paise), 0)::bigint as taxable_paise,
          coalesce(sum(tax_paise), 0)::bigint as tax_paise,
          coalesce(sum(payable_paise), 0)::bigint as sales_paise
        from line_rows
        group by category_id
      )
      select * from grouped
      order by ${sortExpr}
    `);

    const mapped = raw.map((row) => ({
      categoryId: row.category_id,
      categoryName: row.category_name,
      distinctItems: toSafeInt(row.distinct_items, "catDistinctItems"),
      quantitySold: toSafeInt(row.quantity_sold, "catQty"),
      taxablePaise: toSafeInt(row.taxable_paise, "catTaxable"),
      taxPaise: toSafeInt(row.tax_paise, "catTax"),
      salesPaise: toSafeInt(row.sales_paise, "catSales"),
    }));

    const totals = mapped.reduce(
      (acc, row) => ({
        quantitySold: acc.quantitySold + row.quantitySold,
        taxablePaise: acc.taxablePaise + row.taxablePaise,
        taxPaise: acc.taxPaise + row.taxPaise,
        salesPaise: acc.salesPaise + row.salesPaise,
      }),
      { quantitySold: 0, taxablePaise: 0, taxPaise: 0, salesPaise: 0 },
    );

    return {
      period,
      rows: mapped.map((row) => ({
        ...row,
        percentageBps: shareBps(row.salesPaise, totals.salesPaise),
      })),
      totals,
    };
  }, readOnlyTx);
}

export function getPaymentReport(input: {
  startDate?: string;
  endDate?: string;
  paymentMethod?: (typeof paymentMethods)[number];
  page: number;
  pageSize: number;
}): Promise<PaymentReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const summary = await queryPaymentSummary(
      tx,
      period.startDate,
      period.endDate,
      timezone,
      input.paymentMethod,
    );
    const totalCollectionsPaise = summary.reduce(
      (sum, row) => sum + row.amountPaise,
      0,
    );
    const totalRecordCount = summary.reduce(
      (sum, row) => sum + row.recordCount,
      0,
    );

    const where = and(
      sql`${payments.recordedAt} >= ${start}`,
      sql`${payments.recordedAt} < ${end}`,
      input.paymentMethod
        ? eq(payments.method, input.paymentMethod)
        : undefined,
    );

    const [distinctRow] = await tx.execute<{ distinct_orders: string }>(sql`
      select count(distinct invoice_id)::bigint as distinct_orders
      from public.payments
      where recorded_at >= ${start} and recorded_at < ${end}
        and (${input.paymentMethod ?? null}::public.payment_method is null or method = ${input.paymentMethod ?? null}::public.payment_method)
    `);

    const [countRow] = await tx
      .select({ total: count() })
      .from(payments)
      .where(where);
    const recorder = alias(profiles, "recorder");
    const rows = await tx
      .select({
        id: payments.id,
        recordedAt: payments.recordedAt,
        invoiceId: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        orderId: orders.id,
        orderNumber: orders.orderNumber,
        method: payments.method,
        amountPaise: payments.amountPaise,
        cashTenderedPaise: payments.cashTenderedPaise,
        changePaise: payments.changePaise,
        reference: payments.reference,
        recordedByName: recorder.fullName,
      })
      .from(payments)
      .innerJoin(invoices, eq(payments.invoiceId, invoices.id))
      .innerJoin(orders, eq(invoices.orderId, orders.id))
      .leftJoin(recorder, eq(payments.recordedBy, recorder.id))
      .where(where)
      .orderBy(desc(payments.recordedAt), desc(payments.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);

    return {
      period,
      summary,
      totalCollectionsPaise,
      totalRecordCount,
      distinctPaidOrders: toSafeInt(
        distinctRow?.distinct_orders,
        "distinctPaidOrders",
      ),
      rows: rows.map((row) => ({
        ...row,
        recordedAt: row.recordedAt.toISOString(),
      })),
      page: input.page,
      pageSize: input.pageSize,
      total: countRow.total,
    };
  }, readOnlyTx);
}

export function getTaxAndDiscountReport(input: {
  startDate?: string;
  endDate?: string;
}): Promise<TaxReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );

    const taxRows = await tx.execute<{
      tax_mode: "UNREGISTERED" | "INTRA_STATE" | "INTER_STATE";
      rate_bps: number;
      taxable_paise: string;
      cgst_paise: string;
      sgst_paise: string;
      igst_paise: string;
      tax_paise: string;
    }>(sql`
      select
        i.snapshot #>> '{issuer,taxMode}' as tax_mode,
        (bucket ->> 'rateBps')::integer as rate_bps,
        coalesce(sum((bucket ->> 'taxablePaise')::bigint), 0)::bigint as taxable_paise,
        coalesce(sum((bucket ->> 'cgstPaise')::bigint), 0)::bigint as cgst_paise,
        coalesce(sum((bucket ->> 'sgstPaise')::bigint), 0)::bigint as sgst_paise,
        coalesce(sum((bucket ->> 'igstPaise')::bigint), 0)::bigint as igst_paise,
        coalesce(sum((bucket ->> 'taxPaise')::bigint), 0)::bigint as tax_paise
      from public.invoices i
      cross join lateral jsonb_array_elements(i.snapshot #> '{bill,taxRates}') as bucket
      where i.issued_at >= ${start} and i.issued_at < ${end}
      group by tax_mode, rate_bps
      order by tax_mode asc, rate_bps asc
    `);

    const [invTotals] = await tx.execute<{
      completed_orders: string;
      taxable_paise: string;
      cgst_paise: string;
      sgst_paise: string;
      igst_paise: string;
      tax_paise: string;
      included_tax_paise: string;
      additional_tax_paise: string;
      total_discount_paise: string;
      discounted_orders: string;
      eligible_merchandise_paise: string;
      fixed_count: string;
      fixed_discount_paise: string;
      percentage_count: string;
      percentage_discount_paise: string;
    }>(sql`
      select
        count(*)::bigint as completed_orders,
        coalesce(sum((snapshot #>> '{bill,totals,taxablePaise}')::bigint), 0)::bigint as taxable_paise,
        coalesce(sum((snapshot #>> '{bill,totals,cgstPaise}')::bigint), 0)::bigint as cgst_paise,
        coalesce(sum((snapshot #>> '{bill,totals,sgstPaise}')::bigint), 0)::bigint as sgst_paise,
        coalesce(sum((snapshot #>> '{bill,totals,igstPaise}')::bigint), 0)::bigint as igst_paise,
        coalesce(sum((snapshot #>> '{bill,totals,taxPaise}')::bigint), 0)::bigint as tax_paise,
        coalesce(sum((snapshot #>> '{bill,totals,includedTaxPaise}')::bigint), 0)::bigint as included_tax_paise,
        coalesce(sum((snapshot #>> '{bill,totals,additionalTaxPaise}')::bigint), 0)::bigint as additional_tax_paise,
        coalesce(sum((snapshot #>> '{bill,totals,discountPaise}')::bigint), 0)::bigint as total_discount_paise,
        count(*) filter (where (snapshot #>> '{bill,totals,discountPaise}')::bigint > 0)::bigint as discounted_orders,
        coalesce(sum((snapshot #>> '{bill,totals,merchandiseSubtotalPaise}')::bigint), 0)::bigint as eligible_merchandise_paise,
        count(*) filter (where snapshot #>> '{adjustments,discount,kind}' = 'FIXED' and (snapshot #>> '{bill,totals,discountPaise}')::bigint > 0)::bigint as fixed_count,
        coalesce(sum((snapshot #>> '{bill,totals,discountPaise}')::bigint) filter (where snapshot #>> '{adjustments,discount,kind}' = 'FIXED'), 0)::bigint as fixed_discount_paise,
        count(*) filter (where snapshot #>> '{adjustments,discount,kind}' = 'PERCENTAGE' and (snapshot #>> '{bill,totals,discountPaise}')::bigint > 0)::bigint as percentage_count,
        coalesce(sum((snapshot #>> '{bill,totals,discountPaise}')::bigint) filter (where snapshot #>> '{adjustments,discount,kind}' = 'PERCENTAGE'), 0)::bigint as percentage_discount_paise
      from public.invoices
      where issued_at >= ${start} and issued_at < ${end}
    `);

    const totalDiscountPaise = toSafeInt(
      invTotals?.total_discount_paise,
      "discountTotal",
    );
    const discountedOrders = toSafeInt(
      invTotals?.discounted_orders,
      "discountedOrders",
    );
    const eligibleMerchandiseSubtotalPaise = toSafeInt(
      invTotals?.eligible_merchandise_paise,
      "eligibleMerchandise",
    );

    return {
      period,
      rows: taxRows.map((row) => ({
        taxMode: row.tax_mode,
        rateBps: row.rate_bps,
        taxablePaise: toSafeInt(row.taxable_paise, "taxRateTaxable"),
        cgstPaise: toSafeInt(row.cgst_paise, "taxRateCgst"),
        sgstPaise: toSafeInt(row.sgst_paise, "taxRateSgst"),
        igstPaise: toSafeInt(row.igst_paise, "taxRateIgst"),
        taxPaise: toSafeInt(row.tax_paise, "taxRateTotal"),
      })),
      totals: {
        taxablePaise: toSafeInt(invTotals?.taxable_paise, "taxTotalsTaxable"),
        cgstPaise: toSafeInt(invTotals?.cgst_paise, "taxTotalsCgst"),
        sgstPaise: toSafeInt(invTotals?.sgst_paise, "taxTotalsSgst"),
        igstPaise: toSafeInt(invTotals?.igst_paise, "taxTotalsIgst"),
        taxPaise: toSafeInt(invTotals?.tax_paise, "taxTotalsTax"),
        includedTaxPaise: toSafeInt(
          invTotals?.included_tax_paise,
          "taxTotalsIncluded",
        ),
        additionalTaxPaise: toSafeInt(
          invTotals?.additional_tax_paise,
          "taxTotalsAdditional",
        ),
      },
      discounts: {
        totalDiscountPaise,
        discountedOrders,
        completedOrders: toSafeInt(
          invTotals?.completed_orders,
          "discountCompletedOrders",
        ),
        averageDiscountPaise: computeAverageBill(
          totalDiscountPaise,
          discountedOrders,
        ),
        eligibleMerchandiseSubtotalPaise,
        discountRateBps: shareBps(
          totalDiscountPaise,
          eligibleMerchandiseSubtotalPaise,
        ),
        byKind: {
          FIXED: {
            count: toSafeInt(invTotals?.fixed_count, "fixedDiscountCount"),
            discountPaise: toSafeInt(
              invTotals?.fixed_discount_paise,
              "fixedDiscountAmount",
            ),
          },
          PERCENTAGE: {
            count: toSafeInt(
              invTotals?.percentage_count,
              "percentageDiscountCount",
            ),
            discountPaise: toSafeInt(
              invTotals?.percentage_discount_paise,
              "percentageDiscountAmount",
            ),
          },
        },
      },
    };
  }, readOnlyTx);
}

export function getCancellationReport(input: {
  startDate?: string;
  endDate?: string;
  page: number;
  pageSize: number;
}): Promise<CancellationReportResponse> {
  return getDb().transaction(async (tx) => {
    const { timezone, period } = await resolveContext(tx, input);
    const { start, end } = boundaries(
      period.startDate,
      period.endDate,
      timezone,
    );
    const where = and(
      eq(orders.status, "CANCELLED"),
      sql`${orders.cancelledAt} >= ${start}`,
      sql`${orders.cancelledAt} < ${end}`,
    );

    const [summaryRow] = await tx.execute<{
      total: string;
      subtotal_paise: string;
    }>(sql`
      select count(*)::bigint as total, coalesce(sum(subtotal_paise), 0)::bigint as subtotal_paise
      from public.orders
      where status = 'CANCELLED' and cancelled_at >= ${start} and cancelled_at < ${end}
    `);

    const canceller = alias(profiles, "canceller");
    const rows = await tx
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderType: orders.orderType,
        subtotalPaise: orders.subtotalPaise,
        cancelledAt: orders.cancelledAt,
        cancellationReason: orders.cancellationReason,
        cancellerName: canceller.fullName,
      })
      .from(orders)
      .leftJoin(canceller, eq(orders.cancelledBy, canceller.id))
      .where(where)
      .orderBy(desc(orders.cancelledAt), desc(orders.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);

    const total = toSafeInt(summaryRow?.total, "cancellationTotal");

    return {
      period,
      summary: {
        cancelledOrders: total,
        cancelledSubtotalPaise: toSafeInt(
          summaryRow?.subtotal_paise,
          "cancellationSubtotal",
        ),
      },
      rows: rows.map((row) => ({
        id: row.id,
        orderNumber: row.orderNumber,
        orderType: row.orderType,
        subtotalPaise: row.subtotalPaise,
        cancelledAt: row.cancelledAt
          ? new Date(row.cancelledAt).toISOString()
          : "",
        cancellationReason: row.cancellationReason ?? "",
        cancellerName: row.cancellerName,
      })),
      page: input.page,
      pageSize: input.pageSize,
      total,
    };
  }, readOnlyTx);
}
