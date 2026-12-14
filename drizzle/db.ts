import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDatabaseEnv } from "@/lib/env/server";

let db: PostgresJsDatabase | undefined;

export function getDb() {
  if (!db) {
    const { DATABASE_URL } = getDatabaseEnv();
    const host = new URL(DATABASE_URL).hostname;
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(host);
    const client = postgres(DATABASE_URL, {
      prepare: false,
      ssl: local ? false : "require",
      max: 3,
      connect_timeout: 10,
    });
    db = drizzle(client);
  }

  return db;
}
