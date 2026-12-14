import { Suspense } from "react";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "Settings" };

async function AuthorizedSettings() {
  const staff = await requirePageAccess("/settings");
  return <SettingsWorkspace currentAdminId={staff.id} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
      <AuthorizedSettings />
    </Suspense>
  );
}
