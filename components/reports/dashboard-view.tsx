"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { orderMessage, orderTime } from "@/components/orders/order-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { paymentLabels } from "@/lib/billing/model";
import { formatPrice } from "@/lib/menu/model";
import { orderTypeLabels } from "@/lib/orders/model";
import {
  DateRangeBar,
  isValidSelection,
  type DateSelection,
} from "./date-range-bar";
import { DashboardLoading } from "./dashboard-loading";
import { useDashboard } from "./report-client";
import { SalesTrendChart } from "./sales-trend-chart";

function comparisonLabel(
  current: number,
  previous: number,
  fullPriorDay: boolean,
): string {
  const basis = fullPriorDay ? "vs full prior day" : "vs prior period";
  if (previous <= 0)
    return current > 0 ? `New activity (${basis})` : `No prior data (${basis})`;
  const pct = ((current - previous) / previous) * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}% ${basis}`;
}

export function DashboardView({ staffName }: { staffName: string }) {
  const [selection, setSelection] = useState<DateSelection>({
    preset: "today",
  });
  const valid = isValidSelection(selection);
  const query = useDashboard(selection.startDate, selection.endDate, valid);
  const data = query.data;
  const timezone = data?.period.timezone ?? "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Welcome, {staffName}. Track finalized sales, collections, and live
            open orders.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/reports">Full reports</Link>
          </Button>
          <Button asChild>
            <Link href="/pos">
              <Plus aria-hidden="true" /> New bill
            </Link>
          </Button>
        </div>
      </header>

      <DateRangeBar
        selection={selection}
        displayRange={
          data
            ? { startDate: data.period.startDate, endDate: data.period.endDate }
            : undefined
        }
        timezone={timezone}
        refreshing={query.isFetching}
        onChange={(next) => {
          setSelection(next);
          if (!isValidSelection(next))
            toast.error("Select a valid reporting date range up to 366 days.", {
              id: "reports-invalid-range",
            });
        }}
        onRefresh={() =>
          void query.refetch().then((res) => {
            if (res.isError)
              toast.error(orderMessage(res.error), { id: "dashboard-refresh" });
            else
              toast.success("Dashboard refreshed.", {
                id: "dashboard-refresh",
                duration: 1500,
              });
          })
        }
      />

      {!valid ? (
        <p
          role="alert"
          className="rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          Select a valid reporting date range up to 366 days.
        </p>
      ) : query.isPending ? (
        <DashboardLoading />
      ) : query.isError && !data ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          <span>{orderMessage(query.error)}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void query.refetch().then((res) => {
                if (res.isError)
                  toast.error(orderMessage(res.error), {
                    id: "dashboard-refresh",
                  });
                else
                  toast.success("Dashboard refreshed.", {
                    id: "dashboard-refresh",
                    duration: 1500,
                  });
              })
            }
          >
            Retry
          </Button>
        </div>
      ) : (
        data && (
          <div className="animate-in fade-in-0 space-y-6">
            {query.isRefetchError && (
              <p role="alert" className="text-sm text-destructive">
                Showing the last loaded figures. Use Refresh to try again.
              </p>
            )}
            <section
              aria-label="Key metrics"
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Total Sales
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-2xl font-semibold tabular-nums">
                    {formatPrice(data.kpis.totalSalesPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {comparisonLabel(
                      data.kpis.totalSalesPaise,
                      data.kpis.previous.totalSalesPaise,
                      data.kpis.previous.isFullPriorDayComparison,
                    )}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Completed Orders
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-2xl font-semibold tabular-nums">
                    {data.kpis.completedOrders}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {comparisonLabel(
                      data.kpis.completedOrders,
                      data.kpis.previous.completedOrders,
                      data.kpis.previous.isFullPriorDayComparison,
                    )}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    Average Bill Value
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-2xl font-semibold tabular-nums">
                    {formatPrice(data.kpis.averageBillPaise)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Total invoiced sales / completed orders
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">
                      Open Orders
                    </CardTitle>
                    <Badge variant="secondary">Live</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-1">
                  <p className="text-2xl font-semibold tabular-nums">
                    {data.openOrders.count}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Open order subtotal:{" "}
                    {formatPrice(data.openOrders.subtotalPaise)}
                  </p>
                </CardContent>
              </Card>
            </section>

            <section
              aria-label="Period summary metrics"
              className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
            >
              <div>
                <p className="text-xs text-muted-foreground">Pre-tax Sales</p>
                <p className="mt-1 font-semibold tabular-nums">
                  {formatPrice(data.kpis.preTaxSalesPaise)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Tax Collected</p>
                <p className="mt-1 font-semibold tabular-nums">
                  {formatPrice(data.kpis.taxPaise)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Discounts Given</p>
                <p className="mt-1 font-semibold tabular-nums">
                  {formatPrice(data.kpis.discountPaise)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Payment Collections
                </p>
                <p className="mt-1 font-semibold tabular-nums">
                  {formatPrice(data.kpis.collectionsPaise)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  Cancelled Orders
                </p>
                <p className="mt-1 font-semibold tabular-nums">
                  {data.kpis.cancelledOrders} (
                  {formatPrice(data.kpis.cancelledSubtotalPaise)})
                </p>
              </div>
            </section>

            <SalesTrendChart
              bucketMode={data.trend.bucketMode}
              buckets={data.trend.buckets}
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <section
                aria-label="Payment method breakdown"
                className="space-y-3 rounded-xl border bg-card p-4"
              >
                <header>
                  <h2 className="font-semibold">
                    Payment collections by method
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Applied amounts from recorded payments
                  </p>
                </header>
                <ul className="space-y-3">
                  {data.paymentBreakdown.map((row) => (
                    <li key={row.method} className="space-y-1 text-sm">
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span className="font-medium">
                          {paymentLabels[row.method]} ({row.recordCount})
                        </span>
                        <span>
                          {formatPrice(row.amountPaise)} ·{" "}
                          {(row.percentageBps / 100).toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-chart-1"
                          style={{ width: `${row.percentageBps / 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section
                aria-label="Order type breakdown"
                className="space-y-3 rounded-xl border bg-card p-4"
              >
                <header>
                  <h2 className="font-semibold">
                    Completed orders by order type
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Completed order counts and invoiced totals
                  </p>
                </header>
                <ul className="space-y-3">
                  {data.orderTypeBreakdown.map((row) => (
                    <li key={row.orderType} className="space-y-1 text-sm">
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span className="font-medium">
                          {orderTypeLabels[row.orderType]}
                        </span>
                        <span>
                          {row.orderCount} (
                          {(row.percentageBps / 100).toFixed(1)}%) ·{" "}
                          {formatPrice(row.salesPaise)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-chart-2"
                          style={{ width: `${row.percentageBps / 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.6fr)]">
              <section
                aria-label="Top-selling items"
                className="space-y-3 rounded-xl border bg-card p-4"
              >
                <header className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">Top-selling menu items</h2>
                    <p className="text-xs text-muted-foreground">
                      Finalized item sales (tax treatment per item; excludes
                      order charges and round-off)
                    </p>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link href="/reports">View item report</Link>
                  </Button>
                </header>
                {data.topItems.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No items sold in this period.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b text-xs text-muted-foreground">
                        <tr>
                          <th scope="col" className="py-2 pr-3 font-medium">
                            Item
                          </th>
                          <th scope="col" className="py-2 pr-3 font-medium">
                            Category
                          </th>
                          <th
                            scope="col"
                            className="py-2 pr-3 text-right font-medium"
                          >
                            Qty
                          </th>
                          <th
                            scope="col"
                            className="py-2 text-right font-medium"
                          >
                            Sales
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {data.topItems.map((item) => (
                          <tr key={item.menuItemId}>
                            <th scope="row" className="py-2 pr-3 font-medium">
                              {item.itemName}
                              <span className="block text-xs font-normal text-muted-foreground">
                                {item.itemCode}
                              </span>
                            </th>
                            <td className="py-2 pr-3 text-muted-foreground">
                              {item.categoryName}
                            </td>
                            <td className="py-2 pr-3 text-right">
                              {item.quantitySold}
                            </td>
                            <td className="py-2 text-right font-medium whitespace-nowrap">
                              {formatPrice(item.salesPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section
                aria-label="Open order summary"
                className="space-y-3 rounded-xl border bg-card p-4"
              >
                <header className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold">Open order summary</h2>
                  <Badge variant="outline">Current snapshot</Badge>
                </header>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Open order count</dt>
                    <dd className="font-semibold tabular-nums">
                      {data.openOrders.count}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">
                      Open order subtotal
                    </dt>
                    <dd className="font-semibold tabular-nums">
                      {formatPrice(data.openOrders.subtotalPaise)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Oldest open order</dt>
                    <dd className="text-right">
                      {data.openOrders.oldestCreatedAt
                        ? orderTime(
                            data.openOrders.oldestCreatedAt,
                            data.period.timezone,
                          )
                        : "—"}
                    </dd>
                  </div>
                </dl>
                <p className="text-xs text-muted-foreground">
                  Open order subtotals are unpaid working amounts and are
                  excluded from finalized sales.
                </p>
                <Button asChild variant="outline" size="sm" className="w-full">
                  <Link href="/orders?status=OPEN">View open orders</Link>
                </Button>
              </section>
            </div>

            <section
              aria-label="Recent transactions"
              className="space-y-3 rounded-xl border bg-card p-4"
            >
              <header className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">
                    Recent finalized transactions
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Latest invoices issued in this period
                  </p>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/orders?status=COMPLETED">View all</Link>
                </Button>
              </header>
              {data.recentTransactions.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No finalized transactions in this period.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b text-xs text-muted-foreground">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Invoice
                        </th>
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Order
                        </th>
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Issued
                        </th>
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Type
                        </th>
                        <th scope="col" className="py-2 pr-3 font-medium">
                          Payments
                        </th>
                        <th
                          scope="col"
                          className="py-2 pr-3 text-right font-medium"
                        >
                          Total
                        </th>
                        <th scope="col" className="py-2 text-right font-medium">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y tabular-nums">
                      {data.recentTransactions.map((tx) => (
                        <tr
                          key={tx.invoiceId}
                          className="transition-colors duration-150 hover:bg-muted/35"
                        >
                          <th
                            scope="row"
                            className="py-2 pr-3 font-medium whitespace-nowrap"
                          >
                            <Link
                              href={"/invoices/" + tx.invoiceId}
                              className="text-primary underline-offset-4 hover:underline"
                            >
                              {tx.invoiceNumber}
                            </Link>
                          </th>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <Link
                              href={"/orders/" + tx.orderId}
                              className="underline-offset-4 hover:underline"
                            >
                              {tx.orderNumber}
                            </Link>
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap text-muted-foreground">
                            {orderTime(tx.issuedAt, data.period.timezone)}
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {orderTypeLabels[tx.orderType]}
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            {tx.methods.length
                              ? tx.methods
                                  .map((method) => paymentLabels[method])
                                  .join(" + ")
                              : "Zero-value"}
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold whitespace-nowrap">
                            {formatPrice(tx.grandTotalPaise)}
                          </td>
                          <td className="py-2 text-right whitespace-nowrap">
                            <div className="flex justify-end gap-2">
                              <Button asChild variant="ghost" size="sm">
                                <Link href={"/invoices/" + tx.invoiceId}>
                                  Invoice
                                </Link>
                              </Button>
                              <Button asChild variant="outline" size="sm">
                                <Link href={"/orders/" + tx.orderId}>
                                  Order
                                </Link>
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}
