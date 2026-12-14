"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { ClipboardList, Plus } from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceGuard } from "@/components/layouts/workspace-navigation";
import type { CheckoutOrder } from "@/components/billing/checkout";
import { Button } from "@/components/ui/button";
import { formatPrice } from "@/lib/menu/model";
import { createCart, orderLineInput, type CartLine } from "@/lib/orders/cart";
import {
  catalogSnapshot,
  createOrderInput,
  updateOrderInput,
  type OrderDetails,
  type PriceChange,
} from "@/lib/orders/model";
import { CartPanel } from "./cart-panel";
import { HeldOrders } from "./held-orders";
import {
  orderKeys,
  orderMessage,
  orderRequest,
  OrderRequestError,
  useRecordOrder,
} from "./order-client";
import { PosCatalog, useSellableCatalog } from "./pos-catalog";

type PendingSave = {
  id: string | undefined;
  hold: boolean;
  body: object;
  checkout?: boolean;
};

const CheckoutSheet = dynamic(
  () =>
    import("@/components/billing/checkout").then(
      ({ CheckoutSheet }) => CheckoutSheet,
    ),
  {
    loading: () => (
      <p role="status" className="text-sm text-muted-foreground">
        Opening checkout…
      </p>
    ),
  },
);

function taxDescription(snapshot: PriceChange["current"]) {
  const rate =
    snapshot.taxRateBps === null
      ? "Tax rate unset"
      : snapshot.taxRateBps / 100 + "% tax";
  return (
    rate +
    (snapshot.taxInclusive === null
      ? ""
      : snapshot.taxInclusive
        ? ", included"
        : ", exclusive")
  );
}

export function PointOfSale({
  initial,
  initialError,
}: {
  initial?: OrderDetails;
  initialError?: string;
}) {
  const [cart] = useState(() => {
    const store = createCart();
    if (initial) store.getState().load(initial);
    return store;
  });
  const [heldOpen, setHeldOpen] = useState(false);
  const [resumeError, setResumeError] = useState("");
  const [error, setError] = useState(initialError ?? "");
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ambiguous, setAmbiguous] = useState(false);
  const [prices, setPrices] = useState<PriceChange[]>([]);
  const [checkout, setCheckout] = useState<CheckoutOrder | null>(null);
  const operation = useRef(false);
  const paymentPending = useRef(false);
  const retry = useRef<PendingSave | null>(null);
  const createKey = useRef<string | null>(null);
  const catalog = useSellableCatalog();
  const client = useQueryClient();
  const recordOrder = useRecordOrder();
  const locked = busy || ambiguous || prices.length > 0 || checkout !== null;
  const catalogItems = new Map(
    catalog.data?.categories.flatMap((category) =>
      category.items.map((item) => [item.id, { category, item }] as const),
    ),
  );

  useWorkspaceGuard((destination, proceed) => {
    if (destination === window.location.pathname + window.location.search)
      return true;
    if (operation.current || paymentPending.current) {
      toast.warning(
        "Wait for the active save or payment check to finish before leaving.",
        { id: "pos-busy-nav" },
      );
      return false;
    }
    if (!cart.getState().dirty) return true;
    toast.warning("You have unsaved changes in Point of Sale.", {
      id: "pos-unsaved-nav",
      description: "Save or hold your order, or discard changes to leave.",
      action: {
        label: "Discard & leave",
        onClick: () => {
          cart.getState().reset();
          proceed?.();
        },
      },
      cancel: { label: "Stay", onClick: () => {} },
    });
    return false;
  });

  useEffect(() => {
    function onUnload(event: BeforeUnloadEvent) {
      if (
        !cart.getState().dirty &&
        !operation.current &&
        !paymentPending.current
      )
        return;
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [cart]);

  function confirmDiscard(
    actionLabel: string,
    description: string,
    onConfirm: () => void,
  ) {
    if (!cart.getState().dirty) {
      onConfirm();
      return;
    }
    toast.warning("Discard unsaved order changes?", {
      id: "pos-discard-confirm",
      description,
      action: { label: actionLabel, onClick: onConfirm },
      cancel: { label: "Keep editing", onClick: () => {} },
    });
  }

  function available(line: CartLine) {
    const match = catalogItems.get(line.menuItemId);
    if (!match) return;
    const { category, item } = match;
    const variant = item.variants.find(
      (portion) => portion.id === line.menuItemVariantId,
    );
    if (
      item.pricingType === "FIXED" ? line.menuItemVariantId !== null : !variant
    )
      return;
    return catalogSnapshot(category, item, variant ?? null);
  }

  function clear() {
    cart.getState().reset();
    createKey.current = null;
    setError("");
    setConflict(false);
    setPrices([]);
    if (new URLSearchParams(window.location.search).has("order"))
      window.history.replaceState(null, "", "/pos");
  }

  async function save(request: PendingSave) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    setConflict(false);
    try {
      const saved = await orderRequest<OrderDetails>(
        request.id ? "/" + request.id : "",
        request.id ? "PATCH" : "POST",
        request.body,
      );
      retry.current = null;
      setAmbiguous(false);
      recordOrder(saved);
      if (request.hold) clear();
      else cart.getState().load(saved);
      if (request.checkout && saved.status === "OPEN") setCheckout(saved);
      toast.success(saved.orderNumber + (request.hold ? " held." : " saved."));
    } catch (err) {
      const known = err instanceof OrderRequestError && err.status < 500;
      if (!request.id && !known) {
        retry.current = request;
        setAmbiguous(true);
        const msg =
          "The save could not be confirmed. Retry the same save to check whether the order was created.";
        setError(msg);
        toast.error(msg, { id: "pos-save-error" });
      } else {
        retry.current = null;
        setAmbiguous(false);
        if (
          known &&
          err.code === "PRICE_CHANGED" &&
          Array.isArray(err.details)
        ) {
          setPrices(err.details as PriceChange[]);
          void catalog.refetch();
          toast.warning(
            "Menu prices or tax rates changed. Review updated pricing before saving.",
            { id: "pos-price-changed" },
          );
        } else {
          const details =
            known &&
            err.details &&
            typeof err.details === "object" &&
            "index" in err.details
              ? err.details
              : null;
          const line =
            details && typeof details.index === "number"
              ? cart.getState().lines[details.index]
              : null;
          const msg = (line ? line.itemName + ": " : "") + orderMessage(err);
          setError(msg);
          setConflict(
            Boolean(
              request.id &&
              (!known ||
                err.code === "VERSION_CONFLICT" ||
                err.code === "ORDER_CLOSED"),
            ),
          );
          toast.error(msg, { id: "pos-save-error" });
          if (
            known &&
            (err.code === "ITEM_UNAVAILABLE" ||
              err.code === "VARIANT_UNAVAILABLE")
          )
            void catalog.refetch();
        }
      }
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function submit(hold: boolean, startCheckout = false) {
    if (locked || operation.current) return;
    const state = cart.getState();
    if (startCheckout && state.order && !state.dirty) {
      setCheckout({ ...state.order, orderType: state.metadata.orderType });
      return;
    }
    const common = {
      ...state.metadata,
      items: state.lines.map(orderLineInput),
    };
    const result = state.order
      ? updateOrderInput.safeParse({ ...common, version: state.order.version })
      : createOrderInput.safeParse({
          ...common,
          createKey: (createKey.current ??= crypto.randomUUID()),
        });
    if (!result.success) {
      const issue = result.error.issues[0];
      const msg =
        issue?.path[0] === "customerPhone"
          ? "Enter a valid customer phone number."
          : state.lines.length
            ? "Check the order details and item quantities."
            : "Add an item before saving.";
      setError(msg);
      toast.error(msg, { id: "pos-validation" });
      return;
    }
    if (startCheckout)
      void import("@/components/billing/checkout").catch(() => undefined);
    void save({
      id: state.order?.id,
      body: result.data,
      hold,
      checkout: startCheckout,
    });
  }

  async function resume(id: string) {
    if (locked || operation.current) return;
    operation.current = true;
    setBusy(true);
    setError("");
    setResumeError("");
    try {
      await client.cancelQueries({
        queryKey: orderKeys.detail(id),
        exact: true,
      });
      const next = await client.fetchQuery({
        queryKey: orderKeys.detail(id),
        queryFn: () => orderRequest<OrderDetails>("/" + id),
        staleTime: 0,
      });
      if (next.status !== "OPEN")
        throw new Error(
          "This order is no longer open. Its details are available in Orders.",
        );
      cart.getState().load(next);
      createKey.current = null;
      setConflict(false);
      setHeldOpen(false);
      if (new URLSearchParams(window.location.search).has("order"))
        window.history.replaceState(null, "", "/pos");
      toast.success(next.orderNumber + " loaded into POS.", {
        id: "pos-resume",
      });
    } catch (err) {
      const msg = orderMessage(err);
      if (heldOpen) setResumeError(msg);
      else setError(msg);
      toast.error(msg, { id: "pos-resume-error" });
      void client.invalidateQueries({ queryKey: orderKeys.lists });
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Point of Sale
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="min-h-10"
            disabled={locked}
            onClick={() => {
              setResumeError("");
              setHeldOpen(true);
            }}
          >
            <ClipboardList aria-hidden="true" /> Held orders
          </Button>
          <Button
            variant="outline"
            className="min-h-10"
            disabled={locked}
            onClick={() => {
              confirmDiscard(
                "Discard & start new",
                "Starting a new order will discard your unsaved edits.",
                () => {
                  const hadItems =
                    cart.getState().lines.length > 0 ||
                    cart.getState().order !== null;
                  clear();
                  if (hadItems)
                    toast.info("Started a new order.", {
                      id: "pos-clear",
                      duration: 1500,
                    });
                },
              );
            }}
          >
            <Plus aria-hidden="true" /> New order
          </Button>
          <Button asChild variant="ghost" className="min-h-10 md:hidden">
            <a href="#current-order">View cart</a>
          </Button>
        </div>
      </header>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-card p-3 text-sm text-destructive"
        >
          <p>{error}</p>
          {conflict && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                const order = cart.getState().order;
                if (order)
                  confirmDiscard(
                    "Discard & reload",
                    "Reloading the latest saved order will discard your local edits.",
                    () => void resume(order.id),
                  );
              }}
            >
              Reload saved order
            </Button>
          )}
        </div>
      )}
      {prices.length > 0 && (
        <section
          aria-label="Pricing changes"
          className="space-y-3 rounded-lg border border-primary/35 bg-accent p-4"
        >
          <h2 className="font-semibold">Review menu pricing changes</h2>
          <ul className="space-y-2 text-sm">
            {prices.map(({ index, current }) => {
              const old = cart.getState().lines[index];
              return (
                <li key={index}>
                  <p className="font-medium">
                    {current.itemName}
                    {current.variantName && " · " + current.variantName}
                  </p>
                  <p>
                    Cart showed {formatPrice(old.unitPricePaise)} (
                    {taxDescription(old)}). Current price is{" "}
                    {formatPrice(current.unitPricePaise)} (
                    {taxDescription(current)}).
                  </p>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                cart.getState().applyPrices(prices);
                setPrices([]);
                toast.info("Updated menu prices applied to cart.", {
                  id: "pos-prices-applied",
                });
              }}
            >
              Accept updated prices
            </Button>
            <Button variant="outline" onClick={() => setPrices([])}>
              Keep editing
            </Button>
          </div>
        </section>
      )}
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(19rem,0.78fr)] xl:grid-cols-[minmax(0,1fr)_minmax(23rem,0.58fr)]">
        <PosCatalog
          catalog={catalog}
          disabled={locked}
          onAdd={(snapshot) => cart.getState().add(snapshot)}
        />
        <CartPanel
          cart={cart}
          busy={busy}
          locked={ambiguous}
          needsReview={prices.length > 0}
          available={available}
          onSave={submit}
          onCheckout={() => submit(false, true)}
          onRetry={() => {
            if (retry.current) void save(retry.current);
          }}
          onReset={() =>
            confirmDiscard(
              "Discard & clear",
              "Clearing the cart will discard your unsaved items.",
              () => {
                clear();
                toast.info("Cart cleared.", {
                  id: "pos-clear",
                  duration: 1500,
                });
              },
            )
          }
          onCancel={clear}
          onConflict={(err) => {
            setError(err.message);
            setConflict(true);
            toast.error(err.message, { id: "pos-conflict" });
          }}
        />
      </div>
      <HeldOrders
        open={heldOpen}
        onOpenChange={setHeldOpen}
        onResume={(id) =>
          confirmDiscard(
            "Discard & resume",
            "Resuming this held order will discard your unsaved edits.",
            () => void resume(id),
          )
        }
        busy={busy}
        resumeError={resumeError}
      />
      {checkout && (
        <CheckoutSheet
          key={checkout.id}
          order={checkout}
          onClose={() => setCheckout(null)}
          onProtected={(protectedAttempt) => {
            paymentPending.current = protectedAttempt;
          }}
          onVersion={(version) => {
            const current = cart.getState().order;
            if (current?.id !== checkout.id) return;
            cart.setState({ order: { ...current, version } });
            setCheckout({ ...checkout, version });
            void client.invalidateQueries({
              queryKey: orderKeys.detail(current.id),
            });
            void client.invalidateQueries({ queryKey: orderKeys.lists });
          }}
          onSettled={(invoice) => {
            client.setQueryData(["billing", "invoice", invoice.id], invoice);
            client.setQueryData(
              ["billing", "order-invoice", invoice.orderId],
              invoice,
            );
            void client.invalidateQueries({
              queryKey: orderKeys.detail(invoice.orderId),
            });
            void client.invalidateQueries({ queryKey: orderKeys.lists });
            void client.invalidateQueries({ queryKey: ["dashboard"] });
            void client.invalidateQueries({ queryKey: ["reports"] });
            if (cart.getState().order?.id === invoice.orderId) clear();
          }}
        />
      )}
    </div>
  );
}
