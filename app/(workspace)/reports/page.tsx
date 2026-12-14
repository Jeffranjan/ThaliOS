import { Suspense } from "react";
import { ReportsView } from "@/components/reports/reports-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "Sales & Reports" };

async function AuthorizedReports() {
  await requirePageAccess("/reports");
  return <ReportsView />;
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <AuthorizedReports />
    </Suspense>
  );
}
