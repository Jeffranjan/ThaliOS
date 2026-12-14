import { requestBody, staffResponse } from "@/lib/api/route";
import { updateAccountInput } from "@/lib/settings/model";
import { getOwnAccount, updateOwnAccount } from "@/lib/staff/service";

export function GET() {
  return staffResponse("get account", "staff", (actor) =>
    getOwnAccount(actor.id),
  );
}

export function PATCH(request: Request) {
  return staffResponse("update account", "staff", async (actor) =>
    updateOwnAccount(actor.id, await requestBody(request, updateAccountInput)),
  );
}
