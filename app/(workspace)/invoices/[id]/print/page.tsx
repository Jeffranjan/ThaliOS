import { Suspense } from "react";
import { notFound } from "next/navigation";
import { InvoicePrintView } from "@/components/billing/invoice-print";
import { requirePageAccess } from "@/lib/auth/session";
import { resolvePrintFormat } from "@/lib/billing/print";
import { getReceiptPreferences } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export const metadata = { title: "Print invoice" };

async function PrintPage({
  params,
  searchParams,
}: Pick<PageProps<"/invoices/[id]/print">, "params" | "searchParams">) {
  await requirePageAccess("/orders");
  const id = orderId.safeParse((await params).id);
  if (!id.success) notFound();
  const query = await searchParams;
  const preferences = await getReceiptPreferences();
  const { format, invalid } = resolvePrintFormat(
    query.format,
    preferences.defaultFormat,
  );
  const autoPrint = query.autoprint === "1";

  return (
    <InvoicePrintView
      id={id.data}
      initialFormat={format}
      invalidFormat={invalid}
      preferences={preferences}
      autoPrint={autoPrint}
    />
  );
}

export default function Page({
  params,
  searchParams,
}: PageProps<"/invoices/[id]/print">) {
  return (
    <Suspense fallback={<p role="status">Loading invoice for printing…</p>}>
      <PrintPage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
