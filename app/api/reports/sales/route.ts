import { requestQuery, staffResponse } from "@/lib/api/route";
import { dailyReportQuerySchema } from "@/lib/reports/model";
import { getSalesReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get sales report", "admin", async () =>
    getSalesReport(requestQuery(request, dailyReportQuerySchema)),
  );
}
