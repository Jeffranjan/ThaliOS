import { Suspense } from "react";
import { AccountView } from "@/components/settings/account-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "My Account" };

async function AuthorizedAccount() {
  await requirePageAccess();
  return <AccountView />;
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <AuthorizedAccount />
    </Suspense>
  );
}
