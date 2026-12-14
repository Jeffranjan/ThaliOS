import { paymentLabels, type InvoiceDetail } from "../../../lib/billing/model";
import {
  formatInvoiceMoney,
  formatReceiptDateTime,
  invoiceDocumentTitle,
  type CurrencyDisplay,
  type ReceiptPreferences,
} from "../../../lib/billing/print";
import { orderTypeLabels } from "../../../lib/orders/model";

export function ThermalReceipt({
  invoice,
  format,
  preferences,
  currencyDisplay = "symbol",
}: {
  invoice: InvoiceDetail;
  format: "58mm" | "80mm";
  preferences: ReceiptPreferences;
  currencyDisplay?: CurrencyDisplay;
}) {
  const { issuer, customer, order, bill, settledByName } = invoice.snapshot;
  const totals = bill.totals;
  const compact = format === "58mm";
  const money = (paise: number) => formatInvoiceMoney(paise, currencyDisplay);
  const title = invoiceDocumentTitle(issuer.taxMode, issuer.gstin);

  return (
    <article
      aria-label={format + " thermal receipt"}
      data-receipt-format={format}
      className={
        "mx-auto bg-white text-black font-mono tabular-nums antialiased " +
        (compact
          ? "w-[54mm] max-w-full px-1.5 py-2 text-[10.5px] leading-[1.35]"
          : "w-[72mm] max-w-full px-2.5 py-3 text-[12px] leading-[1.4]")
      }
    >
      {preferences.receiptHeader && (
        <p className="mb-2 whitespace-pre-wrap break-words text-center text-[0.92em]">
          {preferences.receiptHeader}
        </p>
      )}

      <header className="space-y-0.5 border-b border-dashed border-black pb-2 text-center">
        <h1 className="text-[1.15em] font-bold tracking-tight uppercase break-words">
          {issuer.name}
        </h1>
        {issuer.legalName && issuer.legalName !== issuer.name && (
          <p className="text-[0.9em] break-words">{issuer.legalName}</p>
        )}
        {issuer.address && (
          <p className="whitespace-pre-wrap break-words text-[0.9em]">
            {issuer.address}
          </p>
        )}
        {issuer.phone && <p className="text-[0.9em]">Ph: {issuer.phone}</p>}
        {issuer.email && (
          <p className="break-all text-[0.9em]">{issuer.email}</p>
        )}
        {issuer.gstin && (
          <p className="text-[0.9em] font-semibold">GSTIN: {issuer.gstin}</p>
        )}
      </header>

      <div className="border-b border-dashed border-black py-1.5 text-center font-bold tracking-wide">
        {title}
      </div>

      <dl className="space-y-0.5 border-b border-dashed border-black py-2 text-[0.92em]">
        <div className="flex justify-between gap-2">
          <dt>Invoice</dt>
          <dd className="font-semibold text-right">{invoice.invoiceNumber}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Date</dt>
          <dd className="text-right">
            {formatReceiptDateTime(invoice.issuedAt, issuer.timezone)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Order</dt>
          <dd className="text-right">
            {order.number} ({orderTypeLabels[order.type]})
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>Cashier</dt>
          <dd className="truncate text-right">{settledByName}</dd>
        </div>
        {(customer.name || customer.phone) && (
          <div className="pt-0.5">
            <dt className="sr-only">Customer</dt>
            <dd className="break-words">
              Customer:{" "}
              {[customer.name, customer.phone].filter(Boolean).join(" · ")}
            </dd>
          </div>
        )}
      </dl>

      <section
        aria-label="Ordered items"
        className="border-b border-dashed border-black py-2"
      >
        {!compact && (
          <div className="mb-1 flex justify-between gap-2 border-b border-black pb-1 text-[0.9em] font-bold">
            <span className="min-w-0 flex-1">Item</span>
            <span className="w-8 text-right">Qty</span>
            <span className="w-20 text-right">Amount</span>
          </div>
        )}
        <ul className="space-y-1.5">
          {bill.lines.map((line) => {
            const label =
              line.itemName +
              (line.variantName ? " (" + line.variantName + ")" : "");
            return (
              <li key={line.orderItemId} className="break-inside-avoid">
                {compact ? (
                  <div>
                    <p className="break-words font-medium">{label}</p>
                    <div className="flex justify-between gap-2 text-[0.92em]">
                      <span>
                        {line.quantity} × {money(line.unitPricePaise)}
                      </span>
                      <span className="font-medium whitespace-nowrap">
                        {money(line.sellingPaise)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 break-words font-medium">
                        {label}
                      </span>
                      <span className="w-8 shrink-0 text-right">
                        {line.quantity}
                      </span>
                      <span className="w-20 shrink-0 text-right whitespace-nowrap font-medium">
                        {money(line.sellingPaise)}
                      </span>
                    </div>
                    <p className="text-[0.85em]">
                      @{money(line.unitPricePaise)}
                      {line.taxRateBps > 0
                        ? ` · GST ${line.taxRateBps / 100}%${line.taxInclusive ? " incl." : ""}`
                        : ""}
                      {line.discountPaise > 0
                        ? ` · Disc -${money(line.discountPaise)}`
                        : ""}
                    </p>
                  </div>
                )}
                {compact && (line.taxRateBps > 0 || line.discountPaise > 0) && (
                  <p className="text-[0.84em]">
                    {line.taxRateBps > 0
                      ? `GST ${line.taxRateBps / 100}%${line.taxInclusive ? " incl." : ""}`
                      : ""}
                    {line.taxRateBps > 0 && line.discountPaise > 0 ? " · " : ""}
                    {line.discountPaise > 0
                      ? `Disc -${money(line.discountPaise)}`
                      : ""}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <dl className="space-y-0.5 border-b border-dashed border-black py-2 text-[0.95em]">
        <div className="flex justify-between gap-2">
          <dt>Merchandise subtotal</dt>
          <dd className="whitespace-nowrap">
            {money(totals.merchandiseSubtotalPaise)}
          </dd>
        </div>
        {totals.discountPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>Discount</dt>
            <dd className="whitespace-nowrap">
              {money(-totals.discountPaise)}
            </dd>
          </div>
        )}
        {totals.packagingPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>Packaging charge</dt>
            <dd className="whitespace-nowrap">
              {money(totals.packagingPaise)}
            </dd>
          </div>
        )}
        {totals.deliveryPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>Delivery charge</dt>
            <dd className="whitespace-nowrap">{money(totals.deliveryPaise)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt>Taxable value</dt>
          <dd className="whitespace-nowrap">{money(totals.taxablePaise)}</dd>
        </div>
        {totals.cgstPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>CGST</dt>
            <dd className="whitespace-nowrap">{money(totals.cgstPaise)}</dd>
          </div>
        )}
        {totals.sgstPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>SGST</dt>
            <dd className="whitespace-nowrap">{money(totals.sgstPaise)}</dd>
          </div>
        )}
        {totals.igstPaise > 0 && (
          <div className="flex justify-between gap-2">
            <dt>IGST</dt>
            <dd className="whitespace-nowrap">{money(totals.igstPaise)}</dd>
          </div>
        )}
        {totals.includedTaxPaise > 0 && (
          <div className="flex justify-between gap-2 text-[0.9em]">
            <dt>Tax incl. in prices</dt>
            <dd className="whitespace-nowrap">
              {money(totals.includedTaxPaise)}
            </dd>
          </div>
        )}
        {totals.additionalTaxPaise > 0 && totals.includedTaxPaise > 0 && (
          <div className="flex justify-between gap-2 text-[0.9em]">
            <dt>Tax added</dt>
            <dd className="whitespace-nowrap">
              {money(totals.additionalTaxPaise)}
            </dd>
          </div>
        )}
        {totals.roundOffPaise !== 0 && (
          <div className="flex justify-between gap-2">
            <dt>Round-off</dt>
            <dd className="whitespace-nowrap">{money(totals.roundOffPaise)}</dd>
          </div>
        )}
      </dl>

      <div className="flex justify-between gap-2 border-b-2 border-black py-2 text-[1.15em] font-bold">
        <span>TOTAL PAYABLE</span>
        <span className="whitespace-nowrap">
          {money(totals.grandTotalPaise)}
        </span>
      </div>

      <section
        aria-label="Payment details"
        className="space-y-1 border-b border-dashed border-black py-2 text-[0.92em]"
      >
        <p className="font-bold uppercase">Payment details</p>
        {invoice.payments.length === 0 ? (
          <p>Settled (Zero-value bill)</p>
        ) : (
          <ul className="space-y-1">
            {invoice.payments.map((payment) => (
              <li key={payment.id}>
                <div className="flex justify-between gap-2">
                  <span>{paymentLabels[payment.method]}</span>
                  <span className="whitespace-nowrap">
                    {money(payment.amountPaise)}
                  </span>
                </div>
                {payment.cashTenderedPaise !== null && (
                  <>
                    <div className="flex justify-between gap-2 text-[0.9em]">
                      <span>Cash received</span>
                      <span className="whitespace-nowrap">
                        {money(payment.cashTenderedPaise)}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2 text-[0.9em]">
                      <span>Change returned</span>
                      <span className="whitespace-nowrap">
                        {money(payment.changePaise ?? 0)}
                      </span>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {invoice.payments.length > 1 && (
          <div className="flex justify-between gap-2 border-t border-dotted border-black pt-1 font-semibold">
            <span>Total paid</span>
            <span className="whitespace-nowrap">
              {money(totals.grandTotalPaise)}
            </span>
          </div>
        )}
      </section>

      {preferences.receiptFooter && (
        <footer className="pt-2 text-center whitespace-pre-wrap break-words text-[0.92em]">
          {preferences.receiptFooter}
        </footer>
      )}
    </article>
  );
}
