
"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { OrderRequestError, orderMessage, orderRequest, orderTime } from "@/components/orders/order-client";
import { formatPrice, parseHundredths } from "@/lib/menu/model";
import { maxPaise, type OrderDetails } from "@/lib/orders/model";
import {
  adjustmentsSchema, emptyAdjustments, paymentLabels, paymentMethods, settlementInput,
  type Adjustments, type BillPreview, type InvoiceDetail, type PaymentInput, type SettlementInput,
} from "@/lib/billing/model";
import type { PrintFormat } from "@/lib/billing/print";
import { BillTotals } from "./bill-totals";
import { PaymentSummary } from "./invoice";

export type CheckoutOrder = Pick<OrderDetails, "id" | "orderNumber" | "orderType" | "version">;
type Draft = { kind: Adjustments["discount"]["kind"]; value: string; reason: string; packaging: string; delivery: string };
type Allocation = { key: string; method: PaymentInput["method"]; amount: string; tendered: string; reference: string };
type PaymentMode = Allocation["method"] | "SPLIT";

function decimal(value: number) {
  return Math.floor(value / 100) + "." + String(value % 100).padStart(2, "0");
}

function editAdjustments(adjustments: Adjustments): Draft {
  return {
    kind: adjustments.discount.kind, value: decimal(adjustments.discount.value), reason: adjustments.discount.reason ?? "",
    packaging: decimal(adjustments.packagingPaise), delivery: decimal(adjustments.deliveryPaise),
  };
}

function parseAdjustments(draft: Draft) {
  return adjustmentsSchema.safeParse({
    discount: draft.kind === "NONE" ? { kind: "NONE", value: 0, reason: null }
      : { kind: draft.kind, value: parseHundredths(draft.value || "0"), reason: draft.reason },
    packagingPaise: parseHundredths(draft.packaging || "0"),
    deliveryPaise: parseHundredths(draft.delivery || "0"),
  });
}

function newAllocation(method: Allocation["method"], amount = ""): Allocation {
  return { key: crypto.randomUUID(), method, amount, tendered: "", reference: "" };
}

const sameAdjustments = (a: Adjustments, b: Adjustments) => JSON.stringify(a) === JSON.stringify(b);
const inputClass = "h-10 w-full rounded-md border bg-background px-2 text-sm";

export function CheckoutSheet({ order, defaultFormat = "80mm", onClose, onVersion, onSettled, onProtected }: {
  order: CheckoutOrder;
  defaultFormat?: PrintFormat;
  onClose: () => void;
  onVersion: (version: number) => void;
  onSettled: (result: InvoiceDetail) => void;
  onProtected: (busy: boolean) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [selected, setSelected] = useState<Adjustments>();
  const [mode, setMode] = useState<PaymentMode>("CASH");
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [reviewed, setReviewed] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState<SettlementInput | null>(null);
  const [result, setResult] = useState<InvoiceDetail | null>(null);
  const inFlight = useRef(false);
  const preview = useQuery({
    queryKey: ["billing", "preview", order.id, order.version, selected ?? null],
    queryFn: () => orderRequest<BillPreview>("/" + order.id + "/billing/preview", "POST", { version: order.version, adjustments: selected }),
    enabled: !result, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  const saved = preview.data;
  const editing = draft ?? editAdjustments(saved?.adjustments ?? selected ?? emptyAdjustments);
  const proposed = parseAdjustments(editing);
  const unreconciled = draft !== null && (!proposed.success || !saved || !sameAdjustments(proposed.data, saved.adjustments));
  const active = saved && !unreconciled && !preview.isFetching && !preview.isError ? saved : null;
  const payable = saved?.bill.totals.grandTotalPaise ?? 0;
  const availableMethods = saved?.enabledMethods?.length ? saved.enabledMethods : [...paymentMethods];
  const primaryMethod = availableMethods[0] ?? "CASH";
  const locked = busy || !!uncertain;
  const paying = reviewed !== null || !!uncertain;

  function patchDraft(values: Partial<Draft>) {
    setError("");
    setDraft({ ...editing, ...values });
  }

  function review() {
    if (!proposed.success) {
      const msg = "Check the discount and charge amounts. Percentages must be between 0 and 100.";
      setError(msg);
      toast.error(msg, { id: "billing-validation" });
      return;
    }
    setError("");
    toast.info("Recalculating bill…", { id: "billing-recalc", duration: 1500 });
    if (selected && sameAdjustments(proposed.data, selected)) void preview.refetch();
    else setSelected(proposed.data);
  }

  async function saveDraft() {
    if (inFlight.current || !active) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const current = await orderRequest<{ version: number; adjustments: Adjustments }>("/" + order.id + "/billing", "PATCH", {
        version: order.version, adjustments: active.adjustments,
      });
      setSelected(undefined);
      setDraft(null);
      onVersion(current.version);
      toast.success("Discount and charges saved to order.", { id: "billing-draft-saved" });
    } catch (err) {
      const msg = orderMessage(err);
      setError(msg);
      toast.error(msg, { id: "billing-draft-error" });
      if (err instanceof OrderRequestError && err.status === 409) void preview.refetch();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function switchPayment(value: PaymentMode, currentPayable = payable, notify = false) {
    setMode(value);
    setError("");
    if (currentPayable === 0) setAllocations([]);
    else if (value === "SPLIT") {
      const first = availableMethods[0] ?? "CASH";
      const second = availableMethods[1] ?? first;
      setAllocations([newAllocation(first), newAllocation(second)]);
    } else setAllocations([newAllocation(value, decimal(currentPayable))]);
    if (notify) {
      toast.info((value === "SPLIT" ? "Split payment" : paymentLabels[value]) + " selected.", { id: "billing-method", duration: 1400 });
    }
  }

  function patchAllocation(key: string, change: Partial<Allocation>) {
    setAllocations((values) => values.map((row) => row.key === key ? { ...row, ...change } : row));
  }

  async function settle(retry?: SettlementInput) {
    if (inFlight.current) return;
    let request = retry;
    if (!request) {
      if (!active || reviewed !== active.fingerprint) return;
      const raw = allocations.map(({ method, amount, tendered, reference }) => method === "CASH"
        ? { method, amountPaise: parseHundredths(amount), cashTenderedPaise: parseHundredths(tendered) }
        : { method, amountPaise: parseHundredths(amount), reference });
      const input = settlementInput.safeParse({ version: order.version, adjustments: active.adjustments,
        fingerprint: active.fingerprint, settlementKey: crypto.randomUUID(), payments: raw });
      if (!input.success) {
        const msg = "Enter valid amounts and cash tender. Use transaction references without card numbers or spaces.";
        setError(msg);
        toast.error(msg, { id: "billing-settle-validation" });
        return;
      }
      request = input.data;
    }
    inFlight.current = true;
    onProtected(true);
    setBusy(true);
    setError("");
    let reconciliationRequired = false;
    try {
      const completed = await orderRequest<InvoiceDetail>("/" + order.id + "/settle", "POST", request);
      setUncertain(null);
      setResult(completed);
      onSettled(completed);
      toast.success("Order settled · " + completed.invoiceNumber + " (" + formatPrice(completed.grandTotalPaise) + ")", { id: "billing-settled" });
    } catch (err) {
      if (err instanceof OrderRequestError && err.status < 500) {
        setUncertain(null);
        setError(err.message);
        toast.error(err.message, { id: "billing-settle-error" });
        if (["PREVIEW_STALE", "VERSION_CONFLICT", "ORDER_CLOSED", "PAYMENT_METHOD_DISABLED"].includes(err.code)) {
          setReviewed(null);
          void preview.refetch();
        }
      } else {
        reconciliationRequired = true;
        setUncertain(request);
        const msg = "The settlement result is uncertain. Retry this same submission to check the saved result before collecting again.";
        setError(msg);
        toast.warning(msg, { id: "billing-settle-uncertain" });
      }
    } finally {
      inFlight.current = false;
      onProtected(reconciliationRequired);
      setBusy(false);
    }
  }

  function close() {
    if (!inFlight.current && !uncertain) onClose();
  }

  const allocated = allocations.reduce((sum, payment) => sum + (parseHundredths(payment.amount) ?? 0), 0);
  const remaining = payable - allocated;
  const openPreview = () => {
    if (active) {
      const hasDisabled = allocations.some((row) => !availableMethods.includes(row.method));
      if (!allocations.length || (payable === 0 && allocations.length) || hasDisabled) switchPayment(primaryMethod);
      else if (mode !== "SPLIT") setAllocations((rows) => rows.map((row) => ({ ...row, amount: decimal(payable) })));
      setReviewed(active.fingerprint);
      setError("");
      toast.info(payable === 0 ? "Review zero-value bill settlement." : "Ready to record " + formatPrice(payable) + " payment.", { id: "billing-pay-step", duration: 1500 });
    }
  };
  const chargeHint = (tax: BillPreview["packagingTax"] | undefined) => tax
    ? (tax.rateBps / 100) + "% GST " + (tax.inclusive ? "included" : "added") : "Charge tax must be configured.";
  const missingOrder = preview.error instanceof OrderRequestError && ["VERSION_CONFLICT", "ORDER_CLOSED"].includes(preview.error.code);

  return <Sheet open onOpenChange={(isOpen) => { if (!isOpen) close(); }}>
    <SheetContent className="w-full gap-0 sm:max-w-lg" showCloseButton={!locked}>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="text-lg">{result ? "Order settled" : paying ? "Record payment" : "Review bill"}</SheetTitle>
        <SheetDescription>{order.orderNumber}{result ? " · " + result.invoiceNumber : ""}</SheetDescription>
      </SheetHeader>
      {result ? <div className="min-h-0 space-y-4 overflow-y-auto p-4">
        <div className="rounded-lg border bg-accent p-4">
          <div className="flex items-center gap-2 font-semibold"><Check aria-hidden="true" className="size-4" />{formatPrice(result.grandTotalPaise)} settled</div>
          <p className="mt-1 text-sm text-muted-foreground">{orderTime(result.issuedAt, result.snapshot.issuer.timezone)}</p>
        </div>
        <PaymentSummary payments={result.payments} />
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={"/invoices/" + result.id + "/print?format=" + defaultFormat + "&autoprint=1"}>
              <Printer aria-hidden="true" /> Print receipt
            </Link>
          </Button>
          <Button asChild variant="outline"><Link href={"/invoices/" + result.id}>View invoice</Link></Button>
          <Button asChild variant="outline"><Link href={"/orders/" + order.id}>View order</Link></Button>
          <Button variant="outline" onClick={close}>Start new order</Button>
        </div>
      </div> : <>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {!paying && <details className="rounded-lg border">
            <summary className="cursor-pointer px-3 py-3 text-sm font-semibold">Discount and charges</summary>
            <div className="space-y-3 px-3 pb-3 text-sm">
              <label className="grid gap-1">Discount type
                <select className={inputClass} disabled={locked} value={editing.kind} onChange={(event) => {
                  const kind = event.target.value;
                  if (kind === "NONE" || kind === "FIXED" || kind === "PERCENTAGE") patchDraft({ kind, value: "0", reason: "" });
                }}>
                  <option value="NONE">No discount</option><option value="FIXED">Fixed amount</option><option value="PERCENTAGE">Percentage</option>
                </select>
              </label>
              {editing.kind !== "NONE" && <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1">{editing.kind === "FIXED" ? "Discount amount (₹)" : "Discount percentage"}
                  <Input inputMode="decimal" value={editing.value} onChange={(event) => patchDraft({ value: event.target.value })} disabled={locked} /></label>
                <label className="grid gap-1">Discount reason
                  <Input value={editing.reason} maxLength={300} onChange={(event) => patchDraft({ reason: event.target.value })} disabled={locked} /></label>
              </div>}
              {order.orderType !== "DINE_IN" && <label className="grid gap-1">Packaging charge (₹)
                <Input inputMode="decimal" value={editing.packaging} onChange={(event) => patchDraft({ packaging: event.target.value })} disabled={locked} />
                <span className="text-xs text-muted-foreground">{chargeHint(saved?.packagingTax)}</span></label>}
              {order.orderType === "DELIVERY" && <label className="grid gap-1">Delivery charge (₹)
                <Input inputMode="decimal" value={editing.delivery} onChange={(event) => patchDraft({ delivery: event.target.value })} disabled={locked} />
                <span className="text-xs text-muted-foreground">{chargeHint(saved?.deliveryTax)}</span></label>}
              {unreconciled && <Button variant="outline" onClick={review} disabled={locked || preview.isFetching}>Recalculate bill</Button>}
              {preview.isError && !missingOrder && <Button variant="ghost" size="sm" disabled={locked || preview.isFetching}
                onClick={() => { setDraft(null); setSelected(emptyAdjustments); setError(""); toast.info("Adjustments cleared. Recalculating bill…", { id: "billing-recalc", duration: 1500 }); }}>Clear adjustments and recalculate</Button>}
              {active && selected && <Button variant="outline" size="sm" onClick={() => void saveDraft()} disabled={locked}>Save adjustments</Button>}
            </div>
          </details>}
          {preview.isPending && !uncertain && <p role="status" className="text-sm text-muted-foreground">Calculating bill…</p>}
          {preview.isError && !uncertain && <div className="space-y-2 text-sm">
            <p role="alert" className="text-destructive">{orderMessage(preview.error)}</p>
            {missingOrder ? <Button asChild variant="outline" size="sm"><Link href={"/orders/" + order.id}>View saved order</Link></Button>
              : <Button variant="outline" size="sm" onClick={() => void preview.refetch()}>Retry preview</Button>}
          </div>}
          {active && !paying && <div className="rounded-lg border p-4"><BillTotals bill={active.bill} /></div>}
          {paying && saved && <>
            <div className="flex justify-between gap-2 rounded-lg border bg-accent p-4 font-semibold">
              <span>Amount payable</span><span className="tabular-nums">{formatPrice(payable)}</span>
            </div>
            {payable === 0 ? <p className="text-sm text-muted-foreground">No payment is needed for this zero-value bill.</p> : <>
              <div className="grid grid-cols-4 gap-1 rounded-md bg-muted p-1" aria-label="Payment method">
                {([...availableMethods, "SPLIT"] as const).map((method) => <Button key={method} className="px-1 sm:px-2" size="sm"
                  variant={method === mode ? "outline" : "ghost"} aria-pressed={method === mode} disabled={locked}
                  onClick={() => switchPayment(method, payable, true)}>{method === "SPLIT" ? "Split" : paymentLabels[method]}</Button>)}
              </div>
              <div className="space-y-2">
                {allocations.map((allocation, index) => {
                  const amount = parseHundredths(allocation.amount) ?? 0;
                  const tendered = parseHundredths(allocation.tendered);
                  const suffix = mode === "SPLIT" ? " " + (index + 1) : "";
                  return <section key={allocation.key} className="space-y-2 rounded-lg border p-3 text-sm" aria-label={"Payment allocation" + suffix}>
                    {mode === "SPLIT" && <div className="flex items-end gap-2">
                      <label className="grid flex-1 gap-1">Method{suffix}
                        <select className={inputClass} value={allocation.method} disabled={locked} onChange={(event) => {
                          const method = availableMethods.find((value) => value === event.target.value);
                          if (method) patchAllocation(allocation.key, { method, tendered: "", reference: "" });
                        }}>{availableMethods.map((method) => <option key={method} value={method}>{paymentLabels[method]}</option>)}</select>
                      </label>
                      <Button size="icon" variant="outline" aria-label={"Remove allocation" + suffix} disabled={locked || allocations.length === 1}
                        onClick={() => setAllocations((rows) => rows.filter(({ key }) => key !== allocation.key))}><Trash2 /></Button>
                    </div>}
                    {mode === "SPLIT" && <label className="grid gap-1">Applied amount{suffix} (₹)
                      <Input inputMode="decimal" value={allocation.amount} disabled={locked}
                        onChange={(event) => patchAllocation(allocation.key, { amount: event.target.value })} /></label>}
                    {allocation.method === "CASH" ? <div className="grid gap-2">
                      <label className="grid gap-1">Cash received{suffix} (₹)<Input inputMode="decimal" value={allocation.tendered}
                        disabled={locked} onChange={(event) => patchAllocation(allocation.key, { tendered: event.target.value })} /></label>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-muted-foreground">Change to return {formatPrice(Math.max(0, (tendered ?? 0) - amount))}</span>
                        <div className="flex flex-wrap gap-1">
                          <Button variant="outline" size="sm" disabled={locked || amount === 0} onClick={() =>
                            patchAllocation(allocation.key, { tendered: decimal(amount) })}>Exact cash</Button>
                          {[10_000, 20_000, 50_000].map((denom) => <Button key={denom} variant="outline" size="sm"
                            disabled={locked || amount === 0 || denom < amount}
                            onClick={() => patchAllocation(allocation.key, { tendered: decimal(denom) })}>₹{denom / 100}</Button>)}
                        </div>
                      </div>
                    </div> : <label className="grid gap-1">Transaction reference{suffix} (optional)
                      <Input maxLength={80} autoComplete="off" value={allocation.reference} disabled={locked}
                        onChange={(event) => patchAllocation(allocation.key, { reference: event.target.value })} /></label>}
                  </section>;
                })}
              </div>
              {mode === "SPLIT" && <Button variant="outline" size="sm" disabled={locked || allocations.length >= 12}
                onClick={() => setAllocations((rows) => [...rows, newAllocation(primaryMethod, remaining > 0 ? decimal(remaining) : "")])}><Plus /> Add allocation</Button>}
              <p className={remaining < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
                {remaining < 0 ? "Over allocated " : "Remaining "}{formatPrice(Math.abs(remaining))}
              </p>
              {allocations.some((payment) => payment.method !== "CASH") &&
                <p className="text-xs text-muted-foreground">Confirm UPI or card payment in the channel where it was received. ThaliOS records payment manually.</p>}
            </>}
          </>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <footer className="flex flex-wrap justify-end gap-2 border-t bg-card p-4">
          {uncertain ? <Button disabled={busy} onClick={() => void settle(uncertain)}>{busy ? "Checking…" : "Retry the same settlement"}</Button> : <>
            <Button variant="outline" disabled={busy} onClick={paying ? () => { setReviewed(null); setError(""); } : close}>{paying ? "Back to bill" : "Close"}</Button>
            {paying ? <Button disabled={locked || !active || active.fingerprint !== reviewed || remaining !== 0 || allocated > maxPaise}
              onClick={() => void settle()}>{busy ? "Recording…" : payable === 0 ? "Complete zero-value bill" : "Confirm payment received"}</Button>
              : <Button disabled={locked || !active} onClick={openPreview}>
                {active ? (payable === 0 ? "Review zero-value bill" : "Pay " + formatPrice(payable)) : "Review payable amount"}
              </Button>}
          </>}
        </footer>
      </>}
    </SheetContent>
  </Sheet>;
}
