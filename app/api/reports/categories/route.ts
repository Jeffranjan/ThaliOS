import { requestQuery, staffResponse } from "@/lib/api/route";
import { categoryReportQuerySchema } from "@/lib/reports/model";
import { getCategorySalesReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get category sales report", "admin", async () =>
    getCategorySalesReport(requestQuery(request, categoryReportQuerySchema)),
  );
}
