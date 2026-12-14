"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useDebounced } from "@/components/menu/menu-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { formatPrice } from "@/lib/menu/model";
import { orderTypeLabels } from "@/lib/orders/model";
import { orderMessage, orderTime, useOrderList } from "./order-client";

export function HeldOrders({
  open,
  onOpenChange,
  onResume,
  busy,
  resumeError,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onResume: (id: string) => void;
  busy: boolean;
  resumeError: string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search);
  const list = useOrderList(
    { search: term, page, status: "OPEN", pageSize: 12 },
    open,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Held orders</SheetTitle>
          <SheetDescription>
            Resume an open order at its latest saved version.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search order or customer"
            aria-label="Search held orders"
          />
          {resumeError && (
            <p role="alert" className="text-sm text-destructive">
              {resumeError}
            </p>
          )}
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {list.isPending && (
              <p role="status" className="text-sm text-muted-foreground">
                Loading held orders…
              </p>
            )}
            {list.isError && (
              <div role="alert" className="space-y-2 text-sm text-destructive">
                {orderMessage(list.error)}{" "}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void list.refetch().then((res) => {
                      if (res.isError) toast.error(orderMessage(res.error));
                      else
                        toast.success("Held orders loaded.", {
                          id: "held-orders-retry",
                          duration: 1500,
                        });
                    })
                  }
                >
                  Retry
                </Button>
              </div>
            )}
            {list.data?.rows.length === 0 && (
              <p className="p-4 text-sm text-muted-foreground">
                No open orders on this page.
              </p>
            )}
            {list.data?.rows.map((order) => (
              <article
                key={order.id}
                className="flex items-start justify-between gap-3 rounded-lg border bg-card p-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">
                    {order.orderNumber}{" "}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">
                      {orderTypeLabels[order.orderType]}
                    </span>
                  </p>
                  <p className="break-words text-xs text-muted-foreground">
                    {orderTime(order.updatedAt, list.data?.timezone)}
                    {order.creatorName && " · " + order.creatorName}
                  </p>
                  {order.customerName && (
                    <p className="break-words text-sm">{order.customerName}</p>
                  )}
                  <p className="text-sm tabular-nums">
                    {order.itemCount} items · {formatPrice(order.subtotalPaise)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => onResume(order.id)}
                  aria-label={"Resume " + order.orderNumber}
                >
                  Resume
                </Button>
              </article>
            ))}
          </div>
          {(page > 1 ||
            (list.data && page * list.data.pageSize < list.data.total)) && (
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous held orders page"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="text-sm">Page {page}</span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next held orders page"
                disabled={
                  !list.data || page * list.data.pageSize >= list.data.total
                }
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
