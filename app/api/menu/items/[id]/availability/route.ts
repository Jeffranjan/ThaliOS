import { validateInput } from "@/lib/api/http";
import { menuBody, menuResponse } from "@/lib/menu/http";
import { availabilityInput, idSchema } from "@/lib/menu/model";
import { setItemAvailability } from "@/lib/menu/write";

export function PATCH(
  request: Request,
  context: RouteContext<"/api/menu/items/[id]/availability">,
) {
  return menuResponse("Set menu item availability", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    const body = await menuBody(request, availabilityInput);
    return setItemAvailability(staff.id, id, body.isAvailable);
  });
}
