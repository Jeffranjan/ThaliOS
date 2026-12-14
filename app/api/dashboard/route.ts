import { requestQuery, staffResponse } from "@/lib/api/route";
import { dateRangeQuerySchema } from "@/lib/reports/model";
import { getDashboardData } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get dashboard", "admin", async () =>
    getDashboardData(requestQuery(request, dateRangeQuerySchema)),
  );
}
