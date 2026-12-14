import { Suspense } from "react";
import { PointOfSale } from "@/components/orders/point-of-sale";
import { PosLoading } from "@/components/orders/pos-loading";
import { WorkspaceMotion } from "@/components/providers/workspace-motion";
import { ApiError } from "@/lib/api/http";
import { requirePageAccess } from "@/lib/auth/session";
import { orderId } from "@/lib/orders/model";
import { getOrder } from "@/lib/orders/service";

export const metadata = { title: "Point of Sale" };

async function PosWorkspace({
  searchParams,
}: Pick<PageProps<"/pos">, "searchParams">) {
  await requirePageAccess("/pos");
  const { order } = await searchParams;
  if (order === undefined) return <PointOfSale key="new" />;
  const parsed = orderId.safeParse(order);
  if (!parsed.success)
    return (
      <PointOfSale key="invalid" initialError="This order link is invalid." />
    );
  const initial = await getOrder(parsed.data).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!initial)
    return (
      <PointOfSale key={parsed.data} initialError="This order was not found." />
    );
  if (initial.status !== "OPEN")
    return (
      <PointOfSale
        key={initial.id}
        initialError="This order is no longer open. Its details are available in Orders."
      />
    );
  return <PointOfSale key={initial.id} initial={initial} />;
}

export default function Page({ searchParams }: PageProps<"/pos">) {
  return (
    <Suspense fallback={<PosLoading />}>
      <WorkspaceMotion>
        <PosWorkspace searchParams={searchParams} />
      </WorkspaceMotion>
    </Suspense>
  );
}
