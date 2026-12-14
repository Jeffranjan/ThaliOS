import { validateInput } from "@/lib/api/http";
import { menuResponse } from "@/lib/menu/http";
import { idSchema } from "@/lib/menu/model";
import { setCategoryArchived } from "@/lib/menu/write";

export function PATCH(_request: Request, context: RouteContext<"/api/menu/categories/[id]/restore">) {
  return menuResponse("Restore menu category", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    return setCategoryArchived(staff.id, id, false);
  });
}
