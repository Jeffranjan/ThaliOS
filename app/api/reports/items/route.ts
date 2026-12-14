import { requestQuery, staffResponse } from "@/lib/api/route";
import { itemReportQuerySchema } from "@/lib/reports/model";
import { getItemSalesReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get item sales report", "admin", async () =>
    getItemSalesReport(requestQuery(request, itemReportQuerySchema)),
  );
}
