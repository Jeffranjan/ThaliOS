import { validateInput } from "@/lib/api/http";
import { requestBody, staffResponse } from "@/lib/api/route";
import { previewInput } from "@/lib/billing/model";
import { previewBill } from "@/lib/billing/service";
import { orderId } from "@/lib/orders/model";

export function POST(
  request: Request,
  { params }: RouteContext<"/api/orders/[id]/billing/preview">,
) {
  return staffResponse("preview bill", "staff", async () =>
    previewBill(
      validateInput(orderId, (await params).id),
      await requestBody(request, previewInput),
    ),
  );
}
