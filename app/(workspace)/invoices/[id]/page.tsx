import { Suspense } from "react";
import { notFound } from "next/navigation";
import { InvoiceView } from "@/components/billing/invoice";
import { requirePageAccess } from "@/lib/auth/session";
import { getReceiptPreferences } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export const metadata = { title: "Invoice details" };

async function Invoice({
  params,
}: Pick<PageProps<"/invoices/[id]">, "params">) {
  await requirePageAccess("/orders");
  const id = orderId.safeParse((await params).id);
  if (!id.success) notFound();
  const preferences = await getReceiptPreferences();
  return <InvoiceView id={id.data} preferences={preferences} />;
}

export default function Page({ params }: PageProps<"/invoices/[id]">) {
  return (
    <Suspense fallback={<p role="status">Loading invoice…</p>}>
      <Invoice params={params} />
    </Suspense>
  );
}
