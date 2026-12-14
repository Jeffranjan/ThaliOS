import { NextResponse } from "next/server";
import { z } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export function validateInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new ApiError(400, "VALIDATION_ERROR", "Check the submitted values.");
  return result.data;
}

const privateHeaders = { "Cache-Control": "private, no-store" };

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json(
    { success: true, data },
    { status, headers: privateHeaders },
  );
}

export function apiFailure(error: unknown, operation: string) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      },
      { status: error.status, headers: privateHeaders },
    );
  }

  console.error("ThaliOS request failed", {
    operation,
    type: error instanceof Error ? error.name : typeof error,
  });

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Something went wrong. Try again.",
      },
    },
    { status: 500, headers: privateHeaders },
  );
}
