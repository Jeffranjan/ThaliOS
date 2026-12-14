import { Suspense } from "react";
import { OrderHistory } from "@/components/orders/order-history";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "Orders" };

async function Orders() {
  await requirePageAccess("/orders");
  return <OrderHistory />;
}

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Loading orders…</p>}>
      <Orders />
    </Suspense>
  );
}
