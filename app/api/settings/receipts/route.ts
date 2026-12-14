import { requestBody, staffResponse } from "@/lib/api/route";
import { receiptSettingsInput } from "@/lib/settings/model";
import { updateReceiptSettings } from "@/lib/settings/service";

export function PATCH(request: Request) {
  return staffResponse("update receipt settings", "admin", async (actor) =>
    updateReceiptSettings(
      actor.id,
      await requestBody(request, receiptSettingsInput),
    ),
  );
}
