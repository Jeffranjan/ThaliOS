import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { createClient } from "@/lib/supabase/server";
import { canAccess, landingPage, type Destination, type Role } from "./policy";

export async function findStaffProfile(userId: string) {
  const [profile] = await getDb()
    .select({ id: profiles.id, fullName: profiles.fullName, role: profiles.role, isActive: profiles.isActive })
    .from(profiles)
    .where(eq(profiles.id, userId));
  return profile ?? null;
}

export const getSession = cache(async () => {
  await io();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error && error.name !== "AuthSessionMissingError" && error.status !== 401 && error.status !== 403) {
    throw new Error("Supabase session verification failed.");
  }
  if (!data.user || error) return { status: "anonymous" } as const;

  const profile = await findStaffProfile(data.user.id);
  if (!profile?.isActive) return { status: "inactive" } as const;

  return { status: "active", staff: { id: profile.id, fullName: profile.fullName, role: profile.role } } as const;
});

export type Staff = Extract<Awaited<ReturnType<typeof getSession>>, { status: "active" }>["staff"];

export async function requirePageAccess(destination?: Destination) {
  const session = await getSession();
  if (session.status === "anonymous") redirect("/login");
  if (session.status === "inactive") redirect("/login?reason=inactive");
  if (destination && !canAccess(session.staff.role, destination)) redirect(landingPage(session.staff.role));
  return session.staff;
}

export async function requireApiAccess(roles?: readonly Role[]) {
  const session = await getSession();
  if (session.status === "anonymous") throw new ApiError(401, "UNAUTHENTICATED", "Sign in to continue.");
  if (session.status === "inactive" || (roles && !roles.includes(session.staff.role))) {
    throw new ApiError(403, "FORBIDDEN", "Your account does not have access.");
  }
  return session.staff;
}
