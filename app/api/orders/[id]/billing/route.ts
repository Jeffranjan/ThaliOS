import { validateInput } from "@/lib/api/http";
import { requestBody, staffResponse } from "@/lib/api/route";
import { saveAdjustmentsInput } from "@/lib/billing/model";
import { saveBillingAdjustments } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/orders/[id]/billing">,
) {
  return staffResponse("save billing adjustments", "staff", async (actor) =>
    saveBillingAdjustments(
      actor.id,
      validateInput(orderId, (await params).id),
      await requestBody(request, saveAdjustmentsInput),
    ),
  );
}
