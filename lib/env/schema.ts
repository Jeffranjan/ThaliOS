import { z } from "zod";

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .regex(/^sb_publishable_[A-Za-z0-9_-]+$/),
});

const databaseUrl = z.url({ protocol: /^postgres(?:ql)?$/ }).refine((value) => {
  if (!URL.canParse(value)) return false;
  const parsed = new URL(value);
  return Boolean(
    parsed.hostname &&
    parsed.username &&
    parsed.password &&
    !value.includes("[YOUR-PASSWORD]"),
  );
}, "Use a PostgreSQL URL with a host, user and password.");

export const databaseEnvSchema = z.object({
  DATABASE_URL: databaseUrl,
  MIGRATION_DATABASE_URL: databaseUrl.optional(),
});

export const adminAuthEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  SUPABASE_SECRET_KEY: z.string().min(20),
});

export function readEnv<T>(schema: z.ZodType<T>, values: object): T {
  const result = schema.safeParse(values);
  if (!result.success) {
    const variables = new Set(
      result.error.issues.map(({ path }) => path.join(".")),
    );
    throw new Error(
      `Missing or invalid configuration for ${[...variables].join(", ")}. Check .env.example.`,
    );
  }
  return result.data;
}
