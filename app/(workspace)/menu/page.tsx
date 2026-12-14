import { Suspense } from "react";
import { MenuManager } from "@/components/menu/menu-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

async function AuthorizedMenu() {
  await requirePageAccess("/menu");
  return <MenuManager />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <Skeleton className="h-52" aria-label="Loading menu management" />
      }
    >
      <AuthorizedMenu />
    </Suspense>
  );
}
