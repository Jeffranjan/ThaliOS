import { menuResponse } from "@/lib/menu/http";
import { getCatalog } from "@/lib/menu/read";

export function GET() {
  return menuResponse("GET sellable menu catalog", "staff", () => getCatalog());
}
