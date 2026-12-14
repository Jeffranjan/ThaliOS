import { menuBody, menuQuery, menuResponse } from "@/lib/menu/http";
import { itemInput, itemQuery } from "@/lib/menu/model";
import { listItems } from "@/lib/menu/read";
import { createItem } from "@/lib/menu/write";

export function GET(request: Request) {
  return menuResponse("GET menu items", "admin", () =>
    listItems(menuQuery(request, itemQuery)),
  );
}

export function POST(request: Request) {
  return menuResponse(
    "POST menu item",
    "admin",
    async ({ id }) => createItem(id, await menuBody(request, itemInput)),
    201,
  );
}
