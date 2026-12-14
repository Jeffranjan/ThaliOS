import { formatPrice } from "@/lib/menu/model";
import type { Bill } from "@/lib/billing/model";

export function BillTotals({ bill }: { bill: Bill }) {
  const t = bill.totals;
  const row = (label: string, paise: number, show = true) =>
    show && (
      <div key={label} className="flex justify-between gap-4">
        <dt>{label}</dt>
        <dd className="whitespace-nowrap tabular-nums">{formatPrice(paise)}</dd>
      </div>
    );
  return (
    <dl className="space-y-2 text-sm text-muted-foreground">
      {row("Merchandise subtotal", t.merchandiseSubtotalPaise)}
      {row("Discount", -t.discountPaise, t.discountPaise !== 0)}
      {row("Packaging charge", t.packagingPaise, t.packagingPaise !== 0)}
      {row("Delivery charge", t.deliveryPaise, t.deliveryPaise !== 0)}
      {row("Taxable value after discount", t.taxablePaise)}
      {row("CGST", t.cgstPaise, t.cgstPaise !== 0)}
      {row("SGST", t.sgstPaise, t.sgstPaise !== 0)}
      {row("IGST", t.igstPaise, t.igstPaise !== 0)}
      {row(
        "Tax already included",
        t.includedTaxPaise,
        t.includedTaxPaise !== 0,
      )}
      {row(
        "Tax added to selling prices",
        t.additionalTaxPaise,
        t.additionalTaxPaise !== 0,
      )}
      {row("Round-off", t.roundOffPaise, t.roundOffPaise !== 0)}
      <div className="flex items-end justify-between gap-3 border-t pt-3 font-semibold text-foreground">
        <dt>Final bill total</dt>
        <dd className="text-xl whitespace-nowrap tabular-nums">
          {formatPrice(t.grandTotalPaise)}
        </dd>
      </div>
    </dl>
  );
}
