import { requestBody, staffResponse } from "@/lib/api/route";
import { changePasswordInput } from "@/lib/settings/model";
import { changeOwnPassword } from "@/lib/staff/service";

export function POST(request: Request) {
  return staffResponse("change password", "staff", async (actor) =>
    changeOwnPassword(
      actor.id,
      await requestBody(request, changePasswordInput),
    ),
  );
}
