import { paymentLabels, type InvoiceDetail } from "../../../lib/billing/model";
import {
  formatInvoiceMoney,
  formatReceiptDateTime,
  invoiceDocumentTitle,
  type CurrencyDisplay,
  type ReceiptPreferences,
} from "../../../lib/billing/print";
import { orderTypeLabels } from "../../../lib/orders/model";

export function A4Invoice({
  invoice,
  preferences,
  currencyDisplay = "symbol",
}: {
  invoice: InvoiceDetail;
  preferences: ReceiptPreferences;
  currencyDisplay?: CurrencyDisplay;
}) {
  const { issuer, customer, order, bill, settledByName, adjustments } =
    invoice.snapshot;
  const totals = bill.totals;
  const money = (paise: number) => formatInvoiceMoney(paise, currencyDisplay);
  const title = invoiceDocumentTitle(issuer.taxMode, issuer.gstin);

  return (
    <article
      aria-label="A4 invoice"
      data-receipt-format="a4"
      className="mx-auto w-full min-w-[640px] max-w-[190mm] bg-white p-6 text-[13px] leading-relaxed text-black tabular-nums antialiased print:min-w-0 print:max-w-none print:p-0"
    >
      {preferences.receiptHeader && (
        <p className="mb-3 border-b border-neutral-300 pb-2 text-center text-xs whitespace-pre-wrap">
          {preferences.receiptHeader}
        </p>
      )}

      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-4">
        <div className="min-w-0 space-y-1">
          <h1 className="text-xl font-bold tracking-tight uppercase break-words">
            {issuer.name}
          </h1>
          {issuer.legalName && issuer.legalName !== issuer.name && (
            <p className="text-xs font-medium">{issuer.legalName}</p>
          )}
          {issuer.address && (
            <p className="whitespace-pre-wrap text-xs">{issuer.address}</p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs">
            {issuer.phone && <span>Phone: {issuer.phone}</span>}
            {issuer.email && <span>Email: {issuer.email}</span>}
          </div>
          {issuer.gstin && (
            <p className="text-xs font-semibold">GSTIN: {issuer.gstin}</p>
          )}
        </div>

        <div className="shrink-0 text-right">
          <p className="text-lg font-bold tracking-wide uppercase">{title}</p>
          <dl className="mt-2 space-y-0.5 text-xs">
            <div>
              <dt className="inline font-medium">Invoice No: </dt>
              <dd className="inline font-semibold">{invoice.invoiceNumber}</dd>
            </div>
            <div>
              <dt className="inline font-medium">Issued: </dt>
              <dd className="inline">
                {formatReceiptDateTime(invoice.issuedAt, issuer.timezone)}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium">Order: </dt>
              <dd className="inline">
                {order.number} ({orderTypeLabels[order.type]})
              </dd>
            </div>
            <div>
              <dt className="inline font-medium">Cashier: </dt>
              <dd className="inline">{settledByName}</dd>
            </div>
          </dl>
        </div>
      </header>

      {(customer.name || customer.phone) && (
        <section
          aria-label="Customer details"
          className="mt-4 rounded border border-neutral-300 p-3 text-xs"
        >
          <h2 className="font-bold uppercase">Customer</h2>
          <p className="mt-1 break-words">
            {[customer.name, customer.phone].filter(Boolean).join(" · ")}
          </p>
        </section>
      )}

      <section aria-label="Invoice items" className="mt-4">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-y border-black bg-neutral-100 print:table-header-group">
            <tr>
              <th scope="col" className="px-2 py-2 font-semibold">
                #
              </th>
              <th scope="col" className="px-2 py-2 font-semibold">
                Item &amp; Variant
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Qty
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Unit Price
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Discount
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Taxable
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Tax Rate
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Tax
              </th>
              <th scope="col" className="px-2 py-2 text-right font-semibold">
                Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-300">
            {bill.lines.map((line, index) => (
              <tr
                key={line.orderItemId}
                className="break-inside-avoid align-top"
              >
                <td className="px-2 py-2">{index + 1}</td>
                <th scope="row" className="px-2 py-2 font-medium">
                  <span className="break-words">
                    {line.itemName}
                    {line.variantName ? " · " + line.variantName : ""}
                  </span>
                  <span className="block text-[11px] font-normal text-neutral-600">
                    {line.itemCode}
                  </span>
                </th>
                <td className="px-2 py-2 text-right">{line.quantity}</td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {money(line.unitPricePaise)}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {line.discountPaise > 0 ? money(line.discountPaise) : "—"}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {money(line.taxablePaise)}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {line.taxRateBps / 100}%{line.taxInclusive ? " incl." : ""}
                </td>
                <td className="px-2 py-2 text-right whitespace-nowrap">
                  {money(line.taxPaise)}
                </td>
                <td className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                  {money(line.payablePaise)}
                </td>
              </tr>
            ))}
            {(
              [
                ["Packaging charge", bill.packaging],
                ["Delivery charge", bill.delivery],
              ] as const
            ).map(
              ([label, charge]) =>
                charge && (
                  <tr key={label} className="break-inside-avoid align-top">
                    <td className="px-2 py-2">—</td>
                    <th scope="row" className="px-2 py-2 font-medium">
                      {label}
                    </th>
                    <td className="px-2 py-2 text-right">1</td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {money(charge.sellingPaise)}
                    </td>
                    <td className="px-2 py-2 text-right">—</td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {money(charge.taxablePaise)}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {charge.taxRateBps / 100}%
                      {charge.taxInclusive ? " incl." : ""}
                    </td>
                    <td className="px-2 py-2 text-right whitespace-nowrap">
                      {money(charge.taxPaise)}
                    </td>
                    <td className="px-2 py-2 text-right font-semibold whitespace-nowrap">
                      {money(charge.payablePaise)}
                    </td>
                  </tr>
                ),
            )}
          </tbody>
        </table>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-6 break-inside-avoid border-t border-black pt-4">
        <div className="space-y-4">
          {bill.taxRates.length > 0 && (
            <section aria-label="Tax breakdown">
              <h2 className="mb-1.5 text-xs font-bold uppercase">
                Tax Summary
              </h2>
              <table className="w-full border-collapse text-left text-xs">
                <thead className="border-y border-neutral-400">
                  <tr>
                    <th scope="col" className="py-1 font-medium">
                      Rate
                    </th>
                    <th scope="col" className="py-1 text-right font-medium">
                      Taxable
                    </th>
                    {issuer.taxMode === "INTER_STATE" ? (
                      <th scope="col" className="py-1 text-right font-medium">
                        IGST
                      </th>
                    ) : (
                      <>
                        <th scope="col" className="py-1 text-right font-medium">
                          CGST
                        </th>
                        <th scope="col" className="py-1 text-right font-medium">
                          SGST
                        </th>
                      </>
                    )}
                    <th scope="col" className="py-1 text-right font-medium">
                      Tax
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {bill.taxRates.map((bucket) => (
                    <tr key={bucket.rateBps}>
                      <td className="py-1">{bucket.rateBps / 100}%</td>
                      <td className="py-1 text-right whitespace-nowrap">
                        {money(bucket.taxablePaise)}
                      </td>
                      {issuer.taxMode === "INTER_STATE" ? (
                        <td className="py-1 text-right whitespace-nowrap">
                          {money(bucket.igstPaise)}
                        </td>
                      ) : (
                        <>
                          <td className="py-1 text-right whitespace-nowrap">
                            {money(bucket.cgstPaise)}
                          </td>
                          <td className="py-1 text-right whitespace-nowrap">
                            {money(bucket.sgstPaise)}
                          </td>
                        </>
                      )}
                      <td className="py-1 text-right whitespace-nowrap font-medium">
                        {money(bucket.taxPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section aria-label="Payment details" className="space-y-1 text-xs">
            <h2 className="font-bold uppercase">Payment Details</h2>
            {invoice.payments.length === 0 ? (
              <p>Settled (Zero-value bill)</p>
            ) : (
              <ul className="space-y-1">
                {invoice.payments.map((payment) => (
                  <li
                    key={payment.id}
                    className="border-b border-neutral-200 pb-1 last:border-b-0"
                  >
                    <div className="flex justify-between gap-2">
                      <span className="font-medium">
                        {paymentLabels[payment.method]}
                      </span>
                      <span className="font-semibold whitespace-nowrap">
                        {money(payment.amountPaise)}
                      </span>
                    </div>
                    {payment.cashTenderedPaise !== null && (
                      <p className="text-[11px] text-neutral-700">
                        Cash received: {money(payment.cashTenderedPaise)} ·
                        Change returned: {money(payment.changePaise ?? 0)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {invoice.payments.length > 0 && (
              <div className="flex justify-between gap-2 border-t border-neutral-400 pt-1 font-semibold">
                <span>Total paid</span>
                <span className="whitespace-nowrap">
                  {money(totals.grandTotalPaise)}
                </span>
              </div>
            )}
          </section>
        </div>

        <section aria-label="Bill summary">
          <dl className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-3">
              <dt>Merchandise subtotal</dt>
              <dd className="whitespace-nowrap">
                {money(totals.merchandiseSubtotalPaise)}
              </dd>
            </div>
            {totals.discountPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>
                  Discount
                  {adjustments.discount.kind === "PERCENTAGE"
                    ? ` (${adjustments.discount.value / 100}%)`
                    : ""}
                </dt>
                <dd className="whitespace-nowrap">
                  {money(-totals.discountPaise)}
                </dd>
              </div>
            )}
            {adjustments.discount.reason && (
              <div className="flex justify-between gap-3 text-[11px] text-neutral-700">
                <dt>Discount reason</dt>
                <dd className="text-right break-words">
                  {adjustments.discount.reason}
                </dd>
              </div>
            )}
            {totals.packagingPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>Packaging charge</dt>
                <dd className="whitespace-nowrap">
                  {money(totals.packagingPaise)}
                </dd>
              </div>
            )}
            {totals.deliveryPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>Delivery charge</dt>
                <dd className="whitespace-nowrap">
                  {money(totals.deliveryPaise)}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-3">
              <dt>Taxable value after discount</dt>
              <dd className="whitespace-nowrap">
                {money(totals.taxablePaise)}
              </dd>
            </div>
            {totals.cgstPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>CGST</dt>
                <dd className="whitespace-nowrap">{money(totals.cgstPaise)}</dd>
              </div>
            )}
            {totals.sgstPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>SGST</dt>
                <dd className="whitespace-nowrap">{money(totals.sgstPaise)}</dd>
              </div>
            )}
            {totals.igstPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>IGST</dt>
                <dd className="whitespace-nowrap">{money(totals.igstPaise)}</dd>
              </div>
            )}
            {totals.includedTaxPaise > 0 && (
              <div className="flex justify-between gap-3 text-neutral-700">
                <dt>Tax already included in selling prices</dt>
                <dd className="whitespace-nowrap">
                  {money(totals.includedTaxPaise)}
                </dd>
              </div>
            )}
            {totals.additionalTaxPaise > 0 && (
              <div className="flex justify-between gap-3">
                <dt>Tax added to selling prices</dt>
                <dd className="whitespace-nowrap">
                  {money(totals.additionalTaxPaise)}
                </dd>
              </div>
            )}
            {totals.roundOffPaise !== 0 && (
              <div className="flex justify-between gap-3">
                <dt>Round-off</dt>
                <dd className="whitespace-nowrap">
                  {money(totals.roundOffPaise)}
                </dd>
              </div>
            )}
            <div className="flex justify-between gap-3 border-t-2 border-black pt-2 text-base font-bold">
              <dt>Grand Total</dt>
              <dd className="whitespace-nowrap">
                {money(totals.grandTotalPaise)}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {preferences.receiptFooter && (
        <footer className="mt-6 break-inside-avoid border-t border-neutral-300 pt-3 text-center text-xs whitespace-pre-wrap">
          {preferences.receiptFooter}
        </footer>
      )}
    </article>
  );
}
