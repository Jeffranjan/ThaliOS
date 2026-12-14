import { Suspense } from "react";
import { DashboardView } from "@/components/reports/dashboard-view";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "Dashboard" };

async function AuthorizedDashboard() {
  const staff = await requirePageAccess("/dashboard");
  return <DashboardView staffName={staff.fullName} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
      <AuthorizedDashboard />
    </Suspense>
  );
}
