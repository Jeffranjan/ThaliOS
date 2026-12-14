import { validateInput } from "@/lib/api/http";
import { staffResponse } from "@/lib/api/route";
import { getInvoice } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export function GET(
  _request: Request,
  { params }: RouteContext<"/api/invoices/[id]">,
) {
  return staffResponse("get invoice", "staff", async () =>
    getInvoice(validateInput(orderId, (await params).id), "id"),
  );
}
