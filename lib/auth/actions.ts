"use server";

import { redirect } from "next/navigation";
import { validateInput } from "@/lib/api/http";
import { createClient } from "@/lib/supabase/server";
import { loginSchema, type LoginValues } from "./login-schema";
import { findStaffProfile } from "./session";
import { landingPage } from "./policy";

export async function login(input: unknown): Promise<{ error: string }> {
  let credentials: LoginValues;
  try {
    credentials = validateInput(loginSchema, input);
  } catch {
    return { error: "Enter a valid email address and password." };
  }

  let destination: string;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword(credentials);
    if (error?.status === 429)
      return { error: "Too many attempts. Wait a moment and try again." };
    if (error && (!error.status || error.status >= 500))
      throw new Error("Supabase sign-in unavailable");
    if (error || !data.user)
      return { error: "That email address or password is incorrect." };

    try {
      const profile = await findStaffProfile(data.user.id);
      if (!profile?.isActive) {
        await supabase.auth.signOut({ scope: "local" });
        return {
          error:
            "Your account does not have access. Contact your administrator.",
        };
      }
      destination = landingPage(profile.role);
    } catch {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("Staff profile lookup failed");
    }
  } catch (error) {
    console.error("ThaliOS sign-in failed", {
      type: error instanceof Error ? error.name : typeof error,
    });
    return { error: "Sign-in is temporarily unavailable. Try again shortly." };
  }
  redirect(destination);
}

export async function logout() {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error && error.name !== "AuthSessionMissingError") {
    console.error("ThaliOS sign-out failed", { type: error.name });
    throw new Error("Unable to sign out. Try again.");
  }
  redirect("/login");
}
