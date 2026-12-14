import "server-only";
import { connection } from "next/server";
import type { z } from "zod";
import {
  ApiError,
  apiFailure,
  apiSuccess,
  validateInput,
} from "@/lib/api/http";
import { requireApiAccess, type Staff } from "@/lib/auth/session";

const maxJsonBytes = 1024 * 1024;

export async function staffResponse<T>(
  operation: string,
  scope: "admin" | "staff",
  run: (user: Staff) => Promise<T>,
  status = 200,
) {
  await connection();
  try {
    const staff = await requireApiAccess(
      scope === "admin" ? ["ADMIN"] : undefined,
    );
    return apiSuccess(await run(staff), status);
  } catch (error) {
    return apiFailure(error, operation);
  }
}

export function requestQuery<T>(request: Request, schema: z.ZodType<T>) {
  const params = new URL(request.url).searchParams;
  if (params.size !== new Set(params.keys()).size)
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Supply each filter only once.",
    );
  return validateInput(schema, Object.fromEntries(params));
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") !== "cross-site") {
    if (origin === null) return;

    // The Route Handler URL may use the internal listener hostname. Use the
    // client-facing host as Next.js does for Server Action origin checks.
    const { protocol, host } = new URL(request.url);
    const effectiveHost =
      request.headers.get("x-forwarded-host")?.split(",", 1)[0]?.trim() ||
      request.headers.get("host") ||
      host;
    const expected = URL.parse(`${protocol}//${effectiveHost}`);
    if (expected && origin === expected.origin) return;
  }
  throw new ApiError(
    403,
    "CROSS_ORIGIN_REQUEST",
    "Send this request from the ThaliOS workspace.",
  );
}

export async function requestBody<T>(
  request: Request,
  schema: z.ZodType<T>,
  allowEmpty = false,
) {
  requireSameOrigin(request);
  if (allowEmpty && !request.body) return validateInput(schema, {});
  if (
    request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    throw new ApiError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Send an application/json request.",
    );
  }
  const tooLarge = () =>
    new ApiError(
      413,
      "PAYLOAD_TOO_LARGE",
      "JSON requests must be 1 MiB or smaller.",
    );
  if (Number(request.headers.get("content-length")) > maxJsonBytes)
    throw tooLarge();
  const reader = request.body?.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let json = "";
  let input: unknown;
  try {
    if (reader) {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > maxJsonBytes) {
          void reader.cancel().catch(() => undefined);
          throw tooLarge();
        }
        json += decoder.decode(chunk.value, { stream: true });
      }
    }
    input = JSON.parse(json + decoder.decode());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "VALIDATION_ERROR", "Send a valid JSON body.");
  } finally {
    reader?.releaseLock();
  }
  return validateInput(schema, input);
}
