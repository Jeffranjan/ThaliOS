"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { useDebounced } from "@/components/menu/menu-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/menu/model";
import {
  orderStatusLabels,
  orderStatuses,
  orderTypeLabels,
  orderTypes,
  type OrderStatus,
  type OrderType,
} from "@/lib/orders/model";
import { CancelOrderButton } from "./cancel-order";
import { orderMessage, orderTime, useOrderList } from "./order-client";

const orderStatusClasses: Record<OrderStatus, string> = {
  OPEN: "border-warning/30 bg-warning/15 text-warning",
  COMPLETED: "border-success/30 bg-success/15 text-success",
  CANCELLED: "border-destructive/30 bg-destructive/15 text-destructive",
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="outline" className={orderStatusClasses[status]}>
      {orderStatusLabels[status]}
    </Badge>
  );
}

export function OrderHistory() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<OrderStatus | undefined>();
  const [orderType, setType] = useState<OrderType | undefined>();
  const [startDate, setStart] = useState("");
  const [endDate, setEnd] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search);
  const invalidDates = Boolean(startDate && endDate && startDate > endDate);
  const list = useOrderList(
    {
      search: term,
      status,
      orderType,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      page,
    },
    !invalidDates,
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Orders
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Find saved orders and resume open ones.
          </p>
        </div>
        <Button asChild>
          <Link href="/pos">
            <Plus aria-hidden="true" /> New order
          </Link>
        </Button>
      </header>
      <section
        className="space-y-3 rounded-xl border bg-card p-4"
        aria-label="Order filters"
      >
        <div className="flex flex-wrap gap-2" aria-label="Order status">
          <Button
            variant={status ? "outline" : "default"}
            aria-pressed={!status}
            onClick={() => {
              setStatus(undefined);
              setPage(1);
            }}
          >
            All orders
          </Button>
          {orderStatuses.map((value) => (
            <Button
              key={value}
              variant={status === value ? "default" : "outline"}
              aria-pressed={status === value}
              onClick={() => {
                setStatus(value);
                setPage(1);
              }}
            >
              {orderStatusLabels[value]}
            </Button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <label className="grid gap-1 text-xs font-medium">
            Search orders
            <span className="relative">
              <Search
                aria-hidden="true"
                className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                className="pl-9"
                placeholder="Order, invoice, name or phone"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </span>
          </label>
          <label className="grid gap-1 text-xs font-medium">
            Order type
            <select
              className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground dark:bg-[#1b1917]"
              value={orderType ?? ""}
              onChange={(event) => {
                setType(
                  orderTypes.find((value) => value === event.target.value),
                );
                setPage(1);
              }}
            >
              <option value="">All types</option>
              {orderTypes.map((value) => (
                <option key={value} value={value}>
                  {orderTypeLabels[value]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-medium">
            From date
            <Input
              type="date"
              value={startDate}
              onChange={(event) => {
                setStart(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="grid gap-1 text-xs font-medium">
            To date
            <Input
              type="date"
              value={endDate}
              onChange={(event) => {
                setEnd(event.target.value);
                setPage(1);
              }}
            />
          </label>
        </div>
      </section>
      {invalidDates ? (
        <p role="alert" className="text-sm text-destructive">
          The end date must be on or after the start date.
        </p>
      ) : list.isPending ? (
        <p
          role="status"
          className="rounded-xl border bg-card p-8 text-sm text-muted-foreground"
        >
          Loading orders…
        </p>
      ) : list.isError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          {orderMessage(list.error)}{" "}
          <Button
            variant="outline"
            onClick={() =>
              void list.refetch().then((res) => {
                if (res.isError) toast.error(orderMessage(res.error));
                else
                  toast.success("Orders refreshed.", {
                    id: "orders-retry",
                    duration: 1500,
                  });
              })
            }
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="animate-in fade-in-0 space-y-5">
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                <tr>
                  {[
                    "Order",
                    "Created",
                    "Type",
                    "Customer",
                    "Items",
                    "Merchandise subtotal",
                    "Final bill",
                    "Status",
                    "Created by",
                    "Actions",
                  ].map((column) => (
                    <th
                      key={column}
                      scope="col"
                      className="px-3 py-3 font-medium whitespace-nowrap"
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.data.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={10}
                      className="p-8 text-center text-muted-foreground"
                    >
                      {status === "COMPLETED"
                        ? "No completed orders match these filters."
                        : "No orders match these filters."}
                    </td>
                  </tr>
                )}
                {list.data.rows.map((order) => (
                  <tr
                    key={order.id}
                    className="align-middle transition-colors duration-150 hover:bg-muted/35"
                  >
                    <th scope="row" className="px-3 py-3 whitespace-nowrap">
                      <Link
                        className="font-medium text-primary underline-offset-4 hover:underline"
                        href={"/orders/" + order.id}
                      >
                        {order.orderNumber}
                      </Link>
                      {order.invoiceNumber && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {order.invoiceNumber}
                        </span>
                      )}
                    </th>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {orderTime(order.createdAt, list.data.timezone)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {orderTypeLabels[order.orderType]}
                    </td>
                    <td className="max-w-40 px-3 py-3 break-words">
                      {order.customerName ?? "—"}
                    </td>
                    <td className="px-3 py-3 tabular-nums">
                      {order.itemCount}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                      {formatPrice(order.subtotalPaise)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                      {order.invoiceTotalPaise === null
                        ? "—"
                        : formatPrice(order.invoiceTotalPaise)}
                    </td>
                    <td className="px-3 py-3">
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td className="max-w-36 px-3 py-3 break-words">
                      {order.creatorName ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <Button asChild variant="ghost" size="sm">
                          <Link
                            href={"/orders/" + order.id}
                            aria-label={"View " + order.orderNumber}
                          >
                            View
                          </Link>
                        </Button>
                        {order.status === "OPEN" && (
                          <>
                            <Button asChild variant="outline" size="sm">
                              <Link
                                prefetch={false}
                                href={"/pos?order=" + order.id}
                                aria-label={"Resume " + order.orderNumber}
                              >
                                Resume
                              </Link>
                            </Button>
                            <CancelOrderButton
                              order={order}
                              onConflict={() => void list.refetch()}
                            />
                          </>
                        )}
                        {order.status === "COMPLETED" && order.invoiceId && (
                          <>
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={"/invoices/" + order.invoiceId}
                                aria-label={"Invoice for " + order.orderNumber}
                              >
                                Invoice
                              </Link>
                            </Button>
                            <Button asChild variant="outline" size="sm">
                              <Link
                                href={"/invoices/" + order.invoiceId + "/print"}
                                aria-label={"Print " + order.orderNumber}
                              >
                                Print
                              </Link>
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
            <p>
              {list.data.total} {list.data.total === 1 ? "order" : "orders"}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous orders page"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft />
              </Button>
              <span>Page {page}</span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next orders page"
                disabled={page * list.data.pageSize >= list.data.total}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
