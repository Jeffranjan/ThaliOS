import { requestBody, staffResponse } from "@/lib/api/route";
import { paymentSettingsInput } from "@/lib/settings/model";
import { updatePaymentSettings } from "@/lib/settings/service";

export function PATCH(request: Request) {
  return staffResponse("update payment settings", "admin", async (actor) =>
    updatePaymentSettings(
      actor.id,
      await requestBody(request, paymentSettingsInput),
    ),
  );
}
