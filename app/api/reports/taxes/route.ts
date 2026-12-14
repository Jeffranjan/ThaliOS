import { requestQuery, staffResponse } from "@/lib/api/route";
import { dateRangeQuerySchema } from "@/lib/reports/model";
import { getTaxAndDiscountReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get tax report", "admin", async () =>
    getTaxAndDiscountReport(requestQuery(request, dateRangeQuerySchema)),
  );
}
