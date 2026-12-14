import { validateInput } from "@/lib/api/http";
import { requestBody, staffResponse } from "@/lib/api/route";
import { orderId } from "@/lib/orders/model";
import { updateStaffInput } from "@/lib/settings/model";
import { updateStaffMember } from "@/lib/staff/service";

export function PATCH(
  request: Request,
  { params }: RouteContext<"/api/staff/[id]">,
) {
  return staffResponse("update staff", "admin", async (actor) =>
    updateStaffMember(
      actor.id,
      validateInput(orderId, (await params).id),
      await requestBody(request, updateStaffInput),
    ),
  );
}
