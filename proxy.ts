import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    "/login",
    "/dashboard/:path*",
    "/pos/:path*",
    "/orders/:path*",
    "/invoices/:path*",
    "/menu/:path*",
    "/reports/:path*",
    "/settings/:path*",
    "/account/:path*",
    "/api/:path*",
  ],
};
