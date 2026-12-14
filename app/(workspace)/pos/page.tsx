import { Suspense } from "react";
import { PointOfSale } from "@/components/orders/point-of-sale";
import { ApiError } from "@/lib/api/http";
import { requirePageAccess } from "@/lib/auth/session";
import { getReceiptPreferences } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";
import { getOrder } from "@/lib/orders/service";

export const metadata = { title: "Point of Sale" };

async function PosWorkspace({ searchParams }: Pick<PageProps<"/pos">, "searchParams">) {
  await requirePageAccess("/pos");
  const { defaultFormat } = await getReceiptPreferences();
  const { order } = await searchParams;
  if (order === undefined) return <PointOfSale key="new" defaultFormat={defaultFormat} />;
  const parsed = orderId.safeParse(order);
  if (!parsed.success) return <PointOfSale key="invalid" initialError="This order link is invalid." defaultFormat={defaultFormat} />;
  const initial = await getOrder(parsed.data).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!initial) return <PointOfSale key={parsed.data} initialError="This order was not found." defaultFormat={defaultFormat} />;
  if (initial.status !== "OPEN") return <PointOfSale key={initial.id} initialError="This order is no longer open. Its details are available in Orders." defaultFormat={defaultFormat} />;
  return <PointOfSale key={initial.id} initial={initial} defaultFormat={defaultFormat} />;
}

export default function Page({ searchParams }: PageProps<"/pos">) {
  return <Suspense fallback={<p role="status">Loading Point of Sale…</p>}><PosWorkspace searchParams={searchParams} /></Suspense>;
}
