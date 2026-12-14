import { requestBody, staffResponse } from "@/lib/api/route";
import { taxSettingsInput } from "@/lib/settings/model";
import { updateTaxSettings } from "@/lib/settings/service";

export function PATCH(request: Request) {
  return staffResponse("update tax settings", "admin", async (actor) =>
    updateTaxSettings(actor.id, await requestBody(request, taxSettingsInput)),
  );
}
