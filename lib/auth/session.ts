import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { profiles } from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { createClient } from "@/lib/supabase/server";
import { canAccess, landingPage, type Destination, type Role } from "./policy";

const authId = z.uuid();

export async function findStaffProfile(userId: string, sessionId?: string) {
  const [profile] = await getDb()
    .select({
      id: profiles.id,
      fullName: profiles.fullName,
      role: profiles.role,
      isActive: profiles.isActive,
      sessionActive: sessionId
        ? sql<boolean>`exists (select 1 from auth.sessions where id = ${sessionId} and user_id = ${userId})`
        : sql<boolean>`true`,
    })
    .from(profiles)
    .where(eq(profiles.id, userId));
  return profile ?? null;
}

export const getSession = cache(async () => {
  await io();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();

  if (
    error &&
    error.name !== "AuthSessionMissingError" &&
    ![400, 401, 403].includes(error.status ?? 0)
  ) {
    throw new Error("Supabase session verification failed.");
  }
  const user = authId.safeParse(data?.claims?.sub);
  const session = authId.safeParse(data?.claims?.session_id);
  if (error || !user.success || !session.success)
    return { status: "anonymous" } as const;

  const profile = await findStaffProfile(user.data, session.data);
  if (!profile?.isActive) return { status: "inactive" } as const;
  if (!profile.sessionActive) return { status: "anonymous" } as const;

  return {
    status: "active",
    staff: { id: profile.id, fullName: profile.fullName, role: profile.role },
  } as const;
});

export type Staff = Extract<
  Awaited<ReturnType<typeof getSession>>,
  { status: "active" }
>["staff"];

export async function requirePageAccess(destination?: Destination) {
  const session = await getSession();
  if (session.status === "anonymous") redirect("/login");
  if (session.status === "inactive") redirect("/login?reason=inactive");
  if (destination && !canAccess(session.staff.role, destination))
    redirect(landingPage(session.staff.role));
  return session.staff;
}

export async function requireApiAccess(roles?: readonly Role[]) {
  const session = await getSession();
  if (session.status === "anonymous")
    throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue.");
  if (
    session.status === "inactive" ||
    (roles && !roles.includes(session.staff.role))
  ) {
    throw new ApiError(403, "FORBIDDEN", "Your account does not have access.");
  }
  return session.staff;
}
