import { validateInput } from "@/lib/api/http";
import { requestBody, staffResponse } from "@/lib/api/route";
import { orderId } from "@/lib/orders/model";
import { updateStaffStatusInput } from "@/lib/settings/model";
import { setStaffStatus } from "@/lib/staff/service";

export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/staff/[id]/status">,
) {
  return staffResponse("update staff status", "admin", async (actor) => {
    const body = await requestBody(request, updateStaffStatusInput);
    return setStaffStatus(
      actor.id,
      validateInput(orderId, (await params).id),
      body.isActive,
    );
  });
}
