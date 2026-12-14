import { validateInput } from "@/lib/api/http";
import { requireSameOrigin } from "@/lib/api/route";
import { menuResponse } from "@/lib/menu/http";
import { idSchema } from "@/lib/menu/model";
import { setItemArchived } from "@/lib/menu/write";

export function PATCH(
  request: Request,
  context: RouteContext<"/api/menu/items/[id]/restore">,
) {
  return menuResponse("Restore menu item", "admin", async (staff) => {
    requireSameOrigin(request);
    const id = validateInput(idSchema, (await context.params).id);
    return setItemArchived(staff.id, id, false);
  });
}
