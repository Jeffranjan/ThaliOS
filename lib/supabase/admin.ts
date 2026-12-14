import "server-only";
import { createClient } from "@supabase/supabase-js";
import { ApiError } from "@/lib/api/http";
import { getAdminAuthEnv } from "@/lib/env/server";

export function createAdminClient() {
  const env = getAdminAuthEnv();
  if (!env) {
    throw new ApiError(
      503,
      "ADMIN_PROVISIONING_UNCONFIGURED",
      "Staff account provisioning requires SUPABASE_SECRET_KEY to be configured on the server.",
    );
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
