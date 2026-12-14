import { validateInput } from "@/lib/api/http";
import { staffResponse } from "@/lib/api/route";
import { getOrderPayments } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export function GET(
  _request: Request,
  { params }: RouteContext<"/api/orders/[id]/payments">,
) {
  return staffResponse("get order payments", "staff", async () =>
    getOrderPayments(validateInput(orderId, (await params).id)),
  );
}
