import { validateInput } from "@/lib/api/http";
import { menuBody, menuResponse } from "@/lib/menu/http";
import { categoryEdit, idSchema } from "@/lib/menu/model";
import { getCategory } from "@/lib/menu/read";
import { updateCategory } from "@/lib/menu/write";

export function GET(
  _request: Request,
  context: RouteContext<"/api/menu/categories/[id]">,
) {
  return menuResponse("GET menu category", "admin", async () =>
    getCategory(validateInput(idSchema, (await context.params).id)),
  );
}

export function PATCH(
  request: Request,
  context: RouteContext<"/api/menu/categories/[id]">,
) {
  return menuResponse("PATCH menu category", "admin", async (staff) => {
    const id = validateInput(idSchema, (await context.params).id);
    return updateCategory(staff.id, id, await menuBody(request, categoryEdit));
  });
}
