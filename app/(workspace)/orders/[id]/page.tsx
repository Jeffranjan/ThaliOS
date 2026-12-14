
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { OrderDetail } from "@/components/orders/order-detail";
import { requirePageAccess } from "@/lib/auth/session";
import { getReceiptPreferences } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export const metadata = { title: "Order details" };

async function Details({ params }: Pick<PageProps<"/orders/[id]">, "params">) {
  await requirePageAccess("/orders");
  const id = orderId.safeParse((await params).id);
  if (!id.success) notFound();
  const preferences = await getReceiptPreferences();
  return <OrderDetail id={id.data} defaultFormat={preferences.defaultFormat} />;
}

export default function Page({ params }: PageProps<"/orders/[id]">) {
  return <Suspense fallback={<p role="status">Loading order details…</p>}><Details params={params} /></Suspense>;
}
