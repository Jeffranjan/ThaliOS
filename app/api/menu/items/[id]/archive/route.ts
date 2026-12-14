import { validateInput } from "@/lib/api/http";
import { menuResponse } from "@/lib/menu/http";
import { idSchema } from "@/lib/menu/model";
import { setItemArchived } from "@/lib/menu/write";

export function PATCH(_request: Request, context: RouteContext<"/api/menu/items/[id]/archive">) {
  return menuResponse("Archive menu item", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    return setItemArchived(staff.id, id, true);
  });
}
