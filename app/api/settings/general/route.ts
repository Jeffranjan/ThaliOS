import { requestBody, staffResponse } from "@/lib/api/route";
import { generalSettingsInput } from "@/lib/settings/model";
import { updateGeneralSettings } from "@/lib/settings/service";

export function PATCH(request: Request) {
  return staffResponse("update general settings", "admin", async (actor) =>
    updateGeneralSettings(
      actor.id,
      await requestBody(request, generalSettingsInput),
    ),
  );
}
