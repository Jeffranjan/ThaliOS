"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "zustand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/menu/model";
import { easeOut, layoutSpring } from "@/lib/motion";
import {
  maxLines,
  maxPaise,
  maxQuantity,
  merchandiseSubtotal,
  orderTypeLabels,
  orderTypes,
  type OrderSnapshot,
} from "@/lib/orders/model";
import type { CartLine, createCart } from "@/lib/orders/cart";
import { CancelOrderButton } from "./cancel-order";
import type { OrderRequestError } from "./order-client";
import { cn } from "cn";

export function CartPanel({
  cart,
  busy,
  locked,
  needsReview,
  onSave,
  onCheckout,
  onRetry,
  onReset,
  onCancel,
  onConflict,
  available,
}: {
  cart: ReturnType<typeof createCart>;
  busy: boolean;
  locked: boolean;
  needsReview: boolean;
  onSave: (hold: boolean) => void;
  onCheckout: () => void;
  onRetry: () => void;
  onReset: () => void;
  onCancel: () => void;
  onConflict: (error: OrderRequestError) => void;
  available: (line: CartLine) => OrderSnapshot | undefined;
}) {
  const state = useStore(cart);
  const count = state.lines.reduce((sum, line) => sum + line.quantity, 0);
  const subtotal = merchandiseSubtotal(state.lines);
  const editDisabled = busy || locked || needsReview;
  const saveDisabled =
    busy || locked || needsReview || subtotal > maxPaise || !count;
  const orderTypeId = useId();

  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [subtotalFlash, setSubtotalFlash] = useState(false);
  const lineTimerRef = useRef<number | null>(null);
  const subtotalTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let prev = cart.getState();
    const unsubscribe = cart.subscribe((next) => {
      const sameOrder =
        prev.order?.id === next.order?.id &&
        prev.order?.version === next.order?.version;
      if (sameOrder && next.dirty) {
        const prevQty = new Map(
          prev.lines.map((line) => [line.key, line.quantity]),
        );
        const changed = next.lines.find((line) => {
          const oldQty = prevQty.get(line.key);
          return oldQty !== undefined && oldQty !== line.quantity;
        });
        if (changed) {
          setHighlightedKey(changed.key);
          if (lineTimerRef.current !== null)
            window.clearTimeout(lineTimerRef.current);
          lineTimerRef.current = window.setTimeout(
            () => setHighlightedKey(null),
            320,
          );
        }
        if (
          merchandiseSubtotal(prev.lines) !== merchandiseSubtotal(next.lines)
        ) {
          setSubtotalFlash(true);
          if (subtotalTimerRef.current !== null)
            window.clearTimeout(subtotalTimerRef.current);
          subtotalTimerRef.current = window.setTimeout(
            () => setSubtotalFlash(false),
            240,
          );
        }
      }
      prev = next;
    });
    return () => {
      unsubscribe();
      if (lineTimerRef.current !== null)
        window.clearTimeout(lineTimerRef.current);
      if (subtotalTimerRef.current !== null)
        window.clearTimeout(subtotalTimerRef.current);
    };
  }, [cart]);

  return (
    <section
      id="current-order"
      aria-label="Current order"
      className="min-w-0 self-start scroll-mt-20 rounded-xl border bg-card shadow-xs xl:sticky xl:top-20"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b px-4 py-4">
        <div>
          <h2 className="text-lg leading-tight font-semibold">Current order</h2>
          <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
            {state.order
              ? state.order.orderNumber +
                (state.dirty ? " · Unsaved changes" : " · Saved")
              : state.dirty
                ? "Unsaved order"
                : "New order"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {state.order && (
            <CancelOrderButton
              order={state.order}
              disabled={editDisabled}
              onCancelled={onCancel}
              onConflict={onConflict}
            />
          )}
          {state.lines.length > 0 && !state.order && (
            <Button
              variant="ghost"
              size="sm"
              disabled={editDisabled}
              onClick={onReset}
            >
              Clear cart
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-3 p-4 pb-3">
        <div
          className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
          aria-label="Order type"
        >
          {orderTypes.map((type) => {
            const selected = state.metadata.orderType === type;
            return (
              <button
                key={type}
                type="button"
                disabled={editDisabled}
                aria-pressed={selected}
                onClick={() => {
                  if (!selected) state.setMetadata({ orderType: type });
                }}
                className={cn(
                  "relative inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-1 text-xs font-medium transition-[color,transform] duration-150 ease-out outline-none active:scale-[0.97] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100 sm:px-2",
                  selected
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {selected && (
                  <motion.span
                    layoutId={`${orderTypeId}-pill`}
                    transition={layoutSpring}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-md border bg-card shadow-xs dark:bg-accent"
                  />
                )}
                <span className="relative z-10">{orderTypeLabels[type]}</span>
              </button>
            );
          })}
        </div>
        <details className="group rounded-lg border text-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 font-medium">
            Customer &amp; order notes{" "}
            <ChevronDown
              aria-hidden="true"
              className="size-4 group-open:rotate-180"
            />
          </summary>
          <div className="grid gap-2 px-3 pb-3">
            <label className="grid gap-1 text-xs">
              Customer name
              <Input
                maxLength={120}
                disabled={editDisabled}
                value={state.metadata.customerName}
                onChange={(event) =>
                  state.setMetadata({ customerName: event.target.value })
                }
              />
            </label>
            <label className="grid gap-1 text-xs">
              Customer phone
              <Input
                type="tel"
                maxLength={40}
                disabled={editDisabled}
                value={state.metadata.customerPhone}
                onChange={(event) =>
                  state.setMetadata({ customerPhone: event.target.value })
                }
              />
            </label>
            <label className="grid gap-1 text-xs">
              Order notes
              <textarea
                className="min-h-16 rounded-md border border-input bg-background p-2 text-sm text-foreground dark:bg-[#1b1917]"
                maxLength={1000}
                disabled={editDisabled}
                value={state.metadata.notes}
                onChange={(event) =>
                  state.setMetadata({ notes: event.target.value })
                }
              />
            </label>
          </div>
        </details>
      </div>
      <div className="relative divide-y overflow-x-hidden border-t md:max-h-[clamp(13rem,calc(100dvh-29rem),42rem)] md:overflow-y-auto">
        {!state.lines.length && (
          <div className="grid justify-items-center gap-2 px-6 py-9 text-center text-muted-foreground">
            <ShoppingBag aria-hidden="true" className="size-7" />
            <p className="text-sm">Select a menu item to start the order.</p>
          </div>
        )}
        <AnimatePresence initial={false} mode="popLayout">
          {state.lines.map((line) => {
            const name =
              line.itemName +
              (line.variantName ? " · " + line.variantName : "");
            const current = available(line);
            const restoring =
              line.savedQuantity !== undefined &&
              line.quantity < line.savedQuantity;
            const highlighted = highlightedKey === line.key;
            return (
              <motion.article
                key={line.key}
                layout="position"
                initial={line.savedId ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, x: 10, scale: 0.98, pointerEvents: "none" }}
                transition={{ duration: 0.16, ease: easeOut }}
                className={cn(
                  "space-y-2 px-4 py-3 transition-[background-color,box-shadow] duration-200",
                  highlighted &&
                    "bg-accent/35 shadow-[inset_3px_0_0_var(--primary)] dark:bg-sidebar-accent/70",
                )}
              >
                <div className="flex justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium">{name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatPrice(line.unitPricePaise)} each
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-medium tabular-nums">
                    {formatPrice(line.unitPricePaise * line.quantity)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-10"
                      aria-label={"Decrease " + name}
                      disabled={editDisabled}
                      onClick={() =>
                        state.quantity(line.key, line.quantity - 1)
                      }
                    >
                      <Minus />
                    </Button>
                    <span
                      className={cn(
                        "min-w-8 text-center text-sm font-medium tabular-nums transition-transform duration-150 ease-out",
                        highlighted &&
                          "scale-115 text-primary dark:text-[#fdba74]",
                      )}
                      aria-label={"Quantity for " + name}
                    >
                      {line.quantity}
                    </span>
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-10"
                      aria-label={"Increase " + name}
                      title={
                        !current && !restoring
                          ? "Currently unavailable to add"
                          : undefined
                      }
                      disabled={
                        editDisabled ||
                        (!restoring &&
                          (!current ||
                            (line.savedId
                              ? state.lines.length >= maxLines
                              : line.quantity >= maxQuantity)))
                      }
                      onClick={() => {
                        if (!line.savedId || restoring)
                          state.quantity(line.key, line.quantity + 1);
                        else if (current) state.add(current, line.notes);
                      }}
                    >
                      <Plus />
                    </Button>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 text-muted-foreground hover:text-destructive"
                    aria-label={"Remove " + name}
                    disabled={editDisabled}
                    onClick={() => state.quantity(line.key, 0)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <Input
                  className="bg-background"
                  value={line.notes}
                  maxLength={500}
                  disabled={editDisabled}
                  aria-label={"Notes for " + name}
                  placeholder="Item notes"
                  onChange={(event) =>
                    state.notes(line.key, event.target.value)
                  }
                />
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>
      <div className="space-y-3 border-t bg-muted/30 p-4">
        <div className="flex items-end justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">
              {count} {count === 1 ? "item" : "items"}
            </p>
            <p className="text-sm font-medium">Merchandise subtotal</p>
          </div>
          <p
            className={cn(
              "origin-right text-xl leading-tight font-semibold tabular-nums transition-[color,transform] duration-200 ease-out",
              subtotalFlash && "scale-[1.03] text-primary dark:text-[#fdba74]",
            )}
            aria-label="Merchandise subtotal"
          >
            {formatPrice(subtotal)}
          </p>
        </div>
        {subtotal > maxPaise && (
          <p role="alert" className="text-sm text-destructive">
            Reduce quantities to stay within the order subtotal limit.
          </p>
        )}
        {locked ? (
          <Button className="h-11 w-full" disabled={busy} onClick={onRetry}>
            {busy ? "Saving…" : "Retry the same save"}
          </Button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              className="h-11"
              disabled={saveDisabled}
              onClick={() => onSave(true)}
            >
              Hold order
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled={saveDisabled}
              onClick={() => onSave(false)}
            >
              {busy ? "Saving…" : "Save order"}
            </Button>
          </div>
        )}
        {!locked && (
          <Button
            className="h-11 w-full"
            disabled={saveDisabled}
            onClick={onCheckout}
          >
            Review bill
          </Button>
        )}
      </div>
    </section>
  );
}
