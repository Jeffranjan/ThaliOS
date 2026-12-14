import "server-only";
import { adminAuthEnvSchema, databaseEnvSchema, readEnv } from "./schema";

export function getDatabaseEnv() {
  return readEnv(databaseEnvSchema, {
    DATABASE_URL: process.env.DATABASE_URL,
    MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL || undefined,
  });
}

export function getAdminAuthEnv() {
  const secret =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  return readEnv(adminAuthEnvSchema, {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SECRET_KEY: secret,
  });
}
