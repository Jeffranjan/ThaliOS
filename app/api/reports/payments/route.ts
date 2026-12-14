import { requestQuery, staffResponse } from "@/lib/api/route";
import { paymentReportQuerySchema } from "@/lib/reports/model";
import { getPaymentReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get payment report", "admin", async () =>
    getPaymentReport(requestQuery(request, paymentReportQuerySchema)),
  );
}
