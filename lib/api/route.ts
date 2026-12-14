import "server-only";
import { connection } from "next/server";
import type { z } from "zod";
import { ApiError, apiFailure, apiSuccess, validateInput } from "@/lib/api/http";
import { requireApiAccess, type Staff } from "@/lib/auth/session";

export async function staffResponse<T>(operation: string, scope: "admin" | "staff", run: (user: Staff) => Promise<T>, status = 200) {
  await connection();
  try {
    const staff = await requireApiAccess(scope === "admin" ? ["ADMIN"] : undefined);
    return apiSuccess(await run(staff), status);
  } catch (error) {
    return apiFailure(error, operation);
  }
}

export function requestQuery<T>(request: Request, schema: z.ZodType<T>) {
  const params = new URL(request.url).searchParams;
  if (params.size !== new Set(params.keys()).size) throw new ApiError(400, "VALIDATION_ERROR", "Supply each filter only once.");
  return validateInput(schema, Object.fromEntries(params));
}

export async function requestBody<T>(request: Request, schema: z.ZodType<T>, allowEmpty = false) {
  if (allowEmpty && !request.body) return validateInput(schema, {});
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Send an application/json request.");
  }
  let input: unknown;
  try {
    input = await request.json();
  } catch {
    throw new ApiError(400, "VALIDATION_ERROR", "Send a valid JSON body.");
  }
  return validateInput(schema, input);
}
