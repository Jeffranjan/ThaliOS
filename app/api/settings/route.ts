import { staffResponse } from "@/lib/api/route";
import { getSettingsState } from "@/lib/settings/service";

export function GET() {
  return staffResponse("get settings", "admin", () => getSettingsState());
}
