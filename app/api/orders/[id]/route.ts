import { validateInput } from "@/lib/api/http";
import { staffResponse, requestBody } from "@/lib/api/route";
import { orderId, updateOrderInput } from "@/lib/orders/model";
import { getOrder, updateOrder } from "@/lib/orders/service";

export function GET(
  _request: Request,
  { params }: RouteContext<"/api/orders/[id]">,
) {
  return staffResponse("get order", "staff", async () =>
    getOrder(validateInput(orderId, (await params).id)),
  );
}

export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/orders/[id]">,
) {
  return staffResponse("update order", "staff", async (staff) =>
    updateOrder(
      staff.id,
      validateInput(orderId, (await params).id),
      await requestBody(request, updateOrderInput),
    ),
  );
}
