import "server-only";

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users } from "./schema";

let db: PostgresJsDatabase | undefined;

export function getDb() {
  if (!db) {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString || connectionString.includes("[YOUR-PASSWORD]")) {
      throw new Error("Set DATABASE_URL to your Supabase transaction pooler URI.");
    }

    // The transaction pooler does not support prepared statements.
    const client = postgres(connectionString, { prepare: false, ssl: "require" });
    db = drizzle(client);
  }

  return db;
}

export function getAllUsers() {
  return getDb().select().from(users);
}
