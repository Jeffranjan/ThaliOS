import { validateInput } from "@/lib/api/http";
import { requestBody, staffResponse } from "@/lib/api/route";
import { settlementInput } from "@/lib/billing/model";
import { settleOrder } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export function POST(
  request: Request,
  { params }: RouteContext<"/api/orders/[id]/settle">,
) {
  return staffResponse("settle order", "staff", async (actor) =>
    settleOrder(
      actor,
      validateInput(orderId, (await params).id),
      await requestBody(request, settlementInput),
    ),
  );
}
