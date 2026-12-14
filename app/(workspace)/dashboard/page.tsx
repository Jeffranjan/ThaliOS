import { Suspense } from "react";
import { DashboardView } from "@/components/reports/dashboard-view";
import { DashboardLoading } from "@/components/reports/dashboard-loading";
import { requirePageAccess } from "@/lib/auth/session";

export const metadata = { title: "Dashboard" };

async function AuthorizedDashboard() {
  const staff = await requirePageAccess("/dashboard");
  return <DashboardView staffName={staff.fullName} />;
}

export default function Page() {
  return (
    <Suspense fallback={<DashboardLoading showHeader />}>
      <AuthorizedDashboard />
    </Suspense>
  );
}
