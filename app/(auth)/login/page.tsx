import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ThemeToggle } from "@/components/layouts/theme-toggle";
import { Brand } from "@/components/shared/brand";
import { Skeleton } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth/session";
import { landingPage } from "@/lib/auth/policy";
import { LoginForm } from "./login-form";

async function LoginContent() {
  const session = await getSession();
  if (session.status === "active") redirect(landingPage(session.staff.role));

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="mb-8 lg:hidden">
        <Brand />
      </div>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Sign in
      </h1>
      <p className="mt-2 mb-7 text-sm leading-relaxed text-muted-foreground">
        Use the staff account provided by your restaurant.
      </p>
      {session.status === "inactive" && (
        <p
          role="status"
          className="mb-5 rounded-lg border bg-accent p-3 text-sm text-accent-foreground"
        >
          Your account does not have access. Contact your administrator.
        </p>
      )}
      <LoginForm />
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-brand-panel px-12 py-10 text-brand-panel-foreground lg:flex lg:flex-col xl:px-16">
        <Brand />
        <div className="relative z-10 my-auto max-w-md pt-12 pb-16">
          <p className="text-[clamp(2.5rem,4.5vw,5rem)] leading-[1.05] font-semibold tracking-[-0.055em]">
            Every order.
            <br />
            Every bill.
            <br />
            <span className="text-brand-highlight">Simplified.</span>
          </p>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-52 -bottom-52 size-[35rem] rounded-full border border-brand-highlight/20"
        >
          <div className="absolute inset-8 rounded-full border border-brand-highlight/20" />
          <div className="absolute inset-16 rounded-full border border-brand-highlight/20" />
          <div className="absolute inset-24 rounded-full border border-brand-highlight/20" />
        </div>
      </aside>
      <section
        aria-label="Staff sign-in"
        className="relative flex items-center px-6 py-12 sm:px-12"
      >
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
          <ThemeToggle />
        </div>
        <Suspense
          fallback={<Skeleton className="mx-auto h-72 w-full max-w-sm" />}
        >
          <LoginContent />
        </Suspense>
      </section>
    </main>
  );
}
