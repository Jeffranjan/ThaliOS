import { requestBody, staffResponse } from "@/lib/api/route";
import { billingSettingsInput } from "@/lib/settings/model";
import { updateBillingSettings } from "@/lib/settings/service";

export function PATCH(request: Request) {
  return staffResponse("update billing settings", "admin", async (actor) =>
    updateBillingSettings(
      actor.id,
      await requestBody(request, billingSettingsInput),
    ),
  );
}
