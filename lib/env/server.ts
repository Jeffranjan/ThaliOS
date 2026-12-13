import "server-only";
import { databaseEnvSchema, readEnv } from "./schema";

export function getDatabaseEnv() {
  return readEnv(databaseEnvSchema, {
    DATABASE_URL: process.env.DATABASE_URL,
    MIGRATION_DATABASE_URL: process.env.MIGRATION_DATABASE_URL || undefined,
  });
}
