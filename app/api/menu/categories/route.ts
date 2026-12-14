import { menuBody, menuQuery, menuResponse } from "@/lib/menu/http";
import { categoryInput, categoryQuery } from "@/lib/menu/model";
import { listCategories } from "@/lib/menu/read";
import { createCategory } from "@/lib/menu/write";

export function GET(request: Request) {
  return menuResponse("GET menu categories", "admin", () =>
    listCategories(menuQuery(request, categoryQuery)),
  );
}

export function POST(request: Request) {
  return menuResponse(
    "POST menu category",
    "admin",
    async ({ id }) =>
      createCategory(id, await menuBody(request, categoryInput)),
    201,
  );
}
