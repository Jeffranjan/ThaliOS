import { requestQuery, staffResponse } from "@/lib/api/route";
import { auditQuerySchema } from "@/lib/settings/model";
import { listAuditLogs } from "@/lib/settings/service";

export function GET(request: Request) {
  return staffResponse("list audit logs", "admin", () =>
    listAuditLogs(requestQuery(request, auditQuerySchema)),
  );
}
