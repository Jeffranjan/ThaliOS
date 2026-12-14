import { requestQuery, staffResponse } from "@/lib/api/route";
import { cancellationReportQuerySchema } from "@/lib/reports/model";
import { getCancellationReport } from "@/lib/reports/service";

export function GET(request: Request) {
  return staffResponse("get cancellation report", "admin", async () =>
    getCancellationReport(requestQuery(request, cancellationReportQuerySchema)),
  );
}
