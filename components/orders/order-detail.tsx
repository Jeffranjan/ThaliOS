"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { CompletedOrderInvoice } from "@/components/billing/invoice";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/menu/model";
import { orderTypeLabels } from "@/lib/orders/model";
import { CancelOrderButton } from "./cancel-order";
import { orderMessage, orderTime, useOrderDetail } from "./order-client";
import { OrderStatusBadge } from "./order-history";

export function OrderDetail({ id }: { id: string }) {
  const query = useOrderDetail(id);
  if (query.isPending) return <p role="status">Loading order details…</p>;
  if (query.isError)
    return (
      <div className="space-y-3">
        <p role="alert" className="text-destructive">
          {orderMessage(query.error)}
        </p>
        <Button
          variant="outline"
          onClick={() =>
            void query.refetch().then((res) => {
              if (res.isError) toast.error(orderMessage(res.error));
              else
                toast.success("Order details loaded.", {
                  id: "order-detail-retry",
                  duration: 1500,
                });
            })
          }
        >
          Retry
        </Button>
        <Button variant="ghost" asChild>
          <Link href="/orders">Back to orders</Link>
        </Button>
      </div>
    );
  const order = query.data;
  const time = (value: string) => orderTime(value, order.timezone);

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" className="-ml-3">
        <Link href="/orders">
          <ArrowLeft aria-hidden="true" /> Orders
        </Link>
      </Button>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              {order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {orderTypeLabels[order.orderType]} · {time(order.createdAt)}
          </p>
        </div>
        {order.status === "OPEN" && (
          <div className="flex items-center gap-2">
            <CancelOrderButton
              order={order}
              onConflict={() => void query.refetch()}
            />
            <Button asChild size="sm">
              <Link prefetch={false} href={"/pos?order=" + order.id}>
                Resume in POS
              </Link>
            </Button>
          </div>
        )}
      </header>
      {order.status === "COMPLETED" && <CompletedOrderInvoice id={id} />}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,0.55fr)]">
        <section
          className="min-w-0 rounded-xl border bg-card"
          aria-label="Ordered items"
        >
          <h2 className="border-b px-4 py-3 font-semibold">Ordered items</h2>
          <div className="divide-y px-4">
            {order.items.map((line) => (
              <div
                key={line.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-3"
              >
                <div className="space-y-1">
                  <p className="break-words font-medium">
                    {line.itemName}
                    {line.variantName && " · " + line.variantName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {line.itemCode} · {line.categoryName}
                  </p>
                  <p className="text-sm tabular-nums">
                    {line.quantity} × {formatPrice(line.unitPricePaise)}
                  </p>
                  {line.notes && (
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {line.notes}
                    </p>
                  )}
                </div>
                <p className="text-sm font-semibold tabular-nums">
                  {formatPrice(line.lineSubtotalPaise)}
                </p>
              </div>
            ))}
          </div>
          <div className="flex justify-between gap-2 border-t bg-muted/30 px-4 py-3 text-sm font-semibold">
            <span>Merchandise subtotal</span>
            <span className="tabular-nums">
              {formatPrice(order.subtotalPaise)}
            </span>
          </div>
        </section>
        <section
          className="space-y-3 rounded-xl border bg-card p-4"
          aria-label="Order information"
        >
          <h2 className="font-semibold">Order information</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Created</dt>
              <dd>
                {time(order.createdAt)}
                {order.creatorName && " · " + order.creatorName}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Last updated</dt>
              <dd>
                {time(order.updatedAt)}
                {order.updaterName && " · " + order.updaterName}
              </dd>
            </div>
            {(order.customerName || order.customerPhone) && (
              <div>
                <dt className="text-muted-foreground">Customer</dt>
                <dd className="break-words">
                  {[order.customerName, order.customerPhone]
                    .filter(Boolean)
                    .join(" · ")}
                </dd>
              </div>
            )}
            {order.notes && (
              <div>
                <dt className="text-muted-foreground">Order notes</dt>
                <dd className="whitespace-pre-wrap break-words">
                  {order.notes}
                </dd>
              </div>
            )}
            {order.cancelledAt && (
              <div className="border-t pt-3">
                <dt className="font-medium text-destructive">Cancelled</dt>
                <dd>
                  {time(order.cancelledAt)}
                  {order.cancellerName && " · " + order.cancellerName}
                </dd>
                <dd className="mt-1 whitespace-pre-wrap break-words">
                  {order.cancellationReason}
                </dd>
              </div>
            )}
          </dl>
        </section>
      </div>
    </div>
  );
}
