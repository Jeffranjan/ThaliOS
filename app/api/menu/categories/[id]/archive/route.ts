import { validateInput } from "@/lib/api/http";
import { menuBody, menuResponse } from "@/lib/menu/http";
import { archiveCategoryInput, idSchema } from "@/lib/menu/model";
import { setCategoryArchived } from "@/lib/menu/write";

export function PATCH(
  request: Request,
  context: RouteContext<"/api/menu/categories/[id]/archive">,
) {
  return menuResponse("Archive menu category", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    const { confirmActiveItems } = await menuBody(
      request,
      archiveCategoryInput,
      true,
    );
    return setCategoryArchived(staff.id, id, true, confirmActiveItems);
  });
}
