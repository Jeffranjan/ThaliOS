import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/layouts/app-shell";
import { WorkspaceProviders } from "@/components/providers/workspace-providers";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

async function AuthenticatedWorkspace({ children }: { children: ReactNode }) {
  const staff = await requirePageAccess();
  return (
    <WorkspaceProviders key={`${staff.id}:${staff.role}`}>
      <AppShell staff={staff}>{children}</AppShell>
    </WorkspaceProviders>
  );
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          className="mx-auto w-full max-w-6xl p-8"
          role="status"
          aria-label="Loading workspace"
        >
          <Skeleton className="h-16 w-full" />
        </div>
      }
    >
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}
