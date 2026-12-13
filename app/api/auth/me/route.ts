import { connection } from "next/server";
import { apiFailure, apiSuccess } from "@/lib/api/http";
import { requireApiAccess } from "@/lib/auth/session";

export async function GET() {
  await connection();
  try {
    return apiSuccess(await requireApiAccess());
  } catch (error) {
    return apiFailure(error, "GET /api/auth/me");
  }
}
