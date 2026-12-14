import { describe, expect, it } from "vitest";
import {
  apiFailure,
  apiSuccess,
  validateInput,
  ApiError,
} from "../../lib/api/http";
import { loginSchema } from "../../lib/auth/login-schema";
import { canAccess, destinations, landingPage } from "../../lib/auth/policy";
import {
  databaseEnvSchema,
  publicEnvSchema,
  readEnv,
} from "../../lib/env/schema";

describe("staff access", () => {
  it("resolves each role to its own landing page", () => {
    expect(landingPage("ADMIN")).toBe("/dashboard");
    expect(landingPage("CASHIER")).toBe("/pos");
  });

  it("gives cashiers only POS and orders", () => {
    expect(
      destinations
        .filter(({ href }) => canAccess("CASHIER", href))
        .map(({ href }) => href),
    ).toEqual(["/pos", "/orders"]);
    expect(destinations.every(({ href }) => canAccess("ADMIN", href))).toBe(
      true,
    );
  });

  it("validates credentials without changing password whitespace", () => {
    expect(
      loginSchema.parse({ email: " staff@example.com ", password: " p " }),
    ).toEqual({ email: "staff@example.com", password: " p " });
    expect(
      loginSchema.safeParse({ email: "wrong", password: "" }).success,
    ).toBe(false);
  });
});

describe("configuration", () => {
  it("identifies invalid database settings without exposing the supplied value", () => {
    expect(() =>
      readEnv(databaseEnvSchema, { DATABASE_URL: "sensitive-value" }),
    ).toThrow(
      /^Missing or invalid configuration for DATABASE_URL\. Check \.env\.example\.$/,
    );
  });

  it("permits a separate migration URI and rejects a placeholder", () => {
    const runtime = "postgresql://tester:synthetic@localhost:5432/thali";
    expect(databaseEnvSchema.safeParse({ DATABASE_URL: runtime }).success).toBe(
      true,
    );
    expect(
      databaseEnvSchema.safeParse({
        DATABASE_URL: runtime,
        MIGRATION_DATABASE_URL: runtime,
      }).success,
    ).toBe(true);
    expect(
      databaseEnvSchema.safeParse({
        DATABASE_URL: runtime.replace("synthetic", "[YOUR-PASSWORD]"),
      }).success,
    ).toBe(false);
  });

  it("rejects a privileged key from the public environment", () => {
    expect(
      publicEnvSchema.safeParse({
        NEXT_PUBLIC_SUPABASE_URL: "https://example.com",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_test",
      }).success,
    ).toBe(false);
  });
});

describe("API contracts", () => {
  it("serializes success and role errors with private caching", async () => {
    const success = apiSuccess({ role: "CASHIER" });
    expect(success.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await success.json()).toEqual({
      success: true,
      data: { role: "CASHIER" },
    });
    const denied = apiFailure(
      new ApiError(403, "FORBIDDEN", "Access denied."),
      "test",
    );
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({
      success: false,
      error: { code: "FORBIDDEN", message: "Access denied." },
    });
  });

  it("rejects invalid requests through the shared validator", () => {
    expect(() => validateInput(loginSchema, { email: "bad" })).toThrow(
      ApiError,
    );
  });
});
