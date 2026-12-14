import { validateInput } from "@/lib/api/http";
import { menuBody, menuResponse } from "@/lib/menu/http";
import { itemEdit, idSchema } from "@/lib/menu/model";
import { getItem } from "@/lib/menu/read";
import { updateItem } from "@/lib/menu/write";

export function GET(
  _request: Request,
  context: RouteContext<"/api/menu/items/[id]">,
) {
  return menuResponse("GET menu item", "admin", async () =>
    getItem(validateInput(idSchema, (await context.params).id)),
  );
}

export function PATCH(
  request: Request,
  context: RouteContext<"/api/menu/items/[id]">,
) {
  return menuResponse("PATCH menu item", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    return updateItem(staff.id, id, await menuBody(request, itemEdit));
  });
}
