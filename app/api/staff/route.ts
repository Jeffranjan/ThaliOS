import { requestBody, requestQuery, staffResponse } from "@/lib/api/route";
import { createStaffInput, staffQuerySchema } from "@/lib/settings/model";
import { createStaffMember, listStaff } from "@/lib/staff/service";

export function GET(request: Request) {
  return staffResponse("list staff", "admin", () =>
    listStaff(requestQuery(request, staffQuerySchema)),
  );
}

export function POST(request: Request) {
  return staffResponse(
    "create staff",
    "admin",
    async (actor) =>
      createStaffMember(actor.id, await requestBody(request, createStaffInput)),
    201,
  );
}
