
"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { orderMessage, orderRequest, orderTime, workspaceRequest } from "@/components/orders/order-client";
import { formatPrice } from "@/lib/menu/model";
import { paymentLabels, type InvoiceDetail, type RecordedPayment } from "@/lib/billing/model";
import { BillTotals } from "./bill-totals";

export function PaymentSummary({ payments }: { payments: RecordedPayment[] }) {
  if (!payments.length) return <p className="text-sm text-muted-foreground">No payment was required for this zero-value bill.</p>;
  return (
    <ul className="divide-y">
      {payments.map((payment) => (
        <li
          key={payment.id}
          className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm"
        >
          <div className="min-w-0">
            <p className="font-medium">{paymentLabels[payment.method]}</p>
            {payment.reference && (
              <p className="break-all text-xs text-muted-foreground">
                Ref {payment.reference}
              </p>
            )}
            {payment.cashTenderedPaise !== null && (
              <p className="text-xs text-muted-foreground">
                Cash received {formatPrice(payment.cashTenderedPaise)} · Change{" "}
                {formatPrice(payment.changePaise ?? 0)}
              </p>
            )}
          </div>
          <p className="font-semibold tabular-nums">
            {formatPrice(payment.amountPaise)}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function CompletedOrderInvoice({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["billing", "order-invoice", id],
    queryFn: () => orderRequest<InvoiceDetail>("/" + id + "/invoice"), retry: false });
  if (query.isPending) return <p role="status" className="text-sm text-muted-foreground">Loading completed bill…</p>;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">{orderMessage(query.error)}</p>;
  const invoice = query.data;
  return <section aria-label="Completed bill" className="space-y-4 rounded-xl border bg-card p-4">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div><h2 className="font-semibold">Invoice {invoice.invoiceNumber}</h2>
        <p className="text-xs text-muted-foreground">{orderTime(invoice.issuedAt, invoice.snapshot.issuer.timezone)} · {invoice.snapshot.settledByName}</p></div>
      <Button asChild variant="outline" size="sm"><Link href={"/invoices/" + invoice.id}>View invoice</Link></Button>
    </header>
    <BillTotals bill={invoice.snapshot.bill} />
    {invoice.snapshot.adjustments.discount.reason &&
      <p className="text-xs text-muted-foreground">Discount reason: {invoice.snapshot.adjustments.discount.reason}</p>}
    <section aria-label="Payment records"><h3 className="mb-1 text-sm font-semibold">Payments</h3><PaymentSummary payments={invoice.payments} /></section>
  </section>;
}

export function InvoiceView({ id }: { id: string }) {
  const query = useQuery({ queryKey: ["billing", "invoice", id],
    queryFn: () => workspaceRequest<InvoiceDetail>("/api/invoices/" + id), retry: false });
  if (query.isPending) return <p role="status">Loading invoice…</p>;
  if (query.isError) return <div className="space-y-3"><p role="alert">{orderMessage(query.error)}</p>
    <Button variant="outline" onClick={() => void query.refetch()}>Retry</Button>
    <Button asChild variant="ghost"><Link href="/orders">Back to orders</Link></Button>
  </div>;
  const invoice = query.data;
  const { issuer, customer, order, bill } = invoice.snapshot;
  return <article className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-3xl font-semibold tracking-tight">Invoice {invoice.invoiceNumber}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{order.number} · {orderTime(invoice.issuedAt, issuer.timezone)}</p></div>
      <Button asChild variant="outline"><Link href={"/orders/" + invoice.orderId}>View order</Link></Button>
    </header>
    <div className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
      <section className="space-y-1 text-sm"><h2 className="text-base font-semibold">{issuer.name}</h2>
        {issuer.legalName && issuer.legalName !== issuer.name && <p>{issuer.legalName}</p>}
        {issuer.address && <p className="whitespace-pre-wrap">{issuer.address}</p>}
        {issuer.gstin && <p>GSTIN {issuer.gstin}</p>}
        {issuer.phone && <p>{issuer.phone}</p>}
        {issuer.email && <p>{issuer.email}</p>}
      </section>
      {(customer.name || customer.phone) && <section className="space-y-1 text-sm"><h2 className="text-base font-semibold">Customer</h2>
        {customer.name && <p>{customer.name}</p>}
        {customer.phone && <p>{customer.phone}</p>}
      </section>}
    </div>
    <section className="overflow-auto rounded-xl border bg-card" aria-label="Invoice breakdown">
      <table className="w-full text-left text-sm">
        <thead className="border-b bg-muted/45"><tr>{["Item", "Qty", "Unit price", "Discount", "Taxable", "Tax", "Line total"].map((label) =>
          <th className="px-3 py-3 font-medium whitespace-nowrap" key={label} scope="col">{label}</th>)}</tr></thead>
        <tbody className="divide-y tabular-nums">
          {bill.lines.map((line) => <tr key={line.orderItemId}>
            <th className="px-3 py-3 font-medium" scope="row">{line.itemName}{line.variantName && " · " + line.variantName}
              <span className="block text-xs text-muted-foreground">{line.itemCode}</span></th>
            <td className="px-3 py-3">{line.quantity}</td><td className="px-3 py-3">{formatPrice(line.unitPricePaise)}</td>
            <td className="px-3 py-3">{formatPrice(line.discountPaise)}</td><td className="px-3 py-3">{formatPrice(line.taxablePaise)}</td>
            <td className="px-3 py-3">{formatPrice(line.taxPaise)}<span className="block text-xs whitespace-nowrap text-muted-foreground">{line.taxRateBps / 100}%{line.taxInclusive ? " incl." : ""}</span></td>
            <td className="px-3 py-3 font-medium">{formatPrice(line.payablePaise)}</td>
          </tr>)}
          {([["Packaging charge", bill.packaging], ["Delivery charge", bill.delivery]] as const).map(([label, line]) => line &&
            <tr key={label}><th className="px-3 py-3 font-medium" scope="row">{label}</th>
              <td className="px-3 py-3">1</td><td className="px-3 py-3">{formatPrice(line.sellingPaise)}</td>
              <td className="px-3 py-3">—</td><td className="px-3 py-3">{formatPrice(line.taxablePaise)}</td>
              <td className="px-3 py-3">{formatPrice(line.taxPaise)}<span className="block text-xs whitespace-nowrap text-muted-foreground">{line.taxRateBps / 100}%{line.taxInclusive ? " incl." : ""}</span></td>
              <td className="px-3 py-3 font-medium">{formatPrice(line.payablePaise)}</td></tr>)}
        </tbody>
      </table>
    </section>
    <div className="grid gap-4 md:grid-cols-2">
      <section className="space-y-2 rounded-xl border bg-card p-4"><h2 className="font-semibold">Payments</h2>
        <PaymentSummary payments={invoice.payments} />
        <p className="text-xs text-muted-foreground">Settled by {invoice.snapshot.settledByName}</p></section>
      <section className="space-y-3 rounded-xl border bg-card p-4"><h2 className="font-semibold">Bill totals</h2>
        <BillTotals bill={bill} />
        {invoice.snapshot.adjustments.discount.reason &&
          <p className="text-xs text-muted-foreground">Discount reason: {invoice.snapshot.adjustments.discount.reason}</p>}
      </section>
    </div>
  </article>;
}
