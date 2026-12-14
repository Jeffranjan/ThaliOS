import { validateInput } from "@/lib/api/http";
import { staffResponse, requestBody } from "@/lib/api/route";
import { cancelOrderInput, orderId } from "@/lib/orders/model";
import { cancelOrder } from "@/lib/orders/service";

export function POST(
  request: Request,
  { params }: RouteContext<"/api/orders/[id]/cancel">,
) {
  return staffResponse("cancel order", "staff", async (staff) =>
    cancelOrder(
      staff.id,
      validateInput(orderId, (await params).id),
      await requestBody(request, cancelOrderInput),
    ),
  );
}
