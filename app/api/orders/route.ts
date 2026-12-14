import { staffResponse, requestBody, requestQuery } from "@/lib/api/route";
import { createOrderInput, orderQuery } from "@/lib/orders/model";
import { createOrder, listOrders } from "@/lib/orders/service";

export function GET(request: Request) {
  return staffResponse("list orders", "staff", () =>
    listOrders(requestQuery(request, orderQuery)),
  );
}

export function POST(request: Request) {
  return staffResponse(
    "create order",
    "staff",
    async (staff) =>
      createOrder(staff.id, await requestBody(request, createOrderInput)),
    201,
  );
}
