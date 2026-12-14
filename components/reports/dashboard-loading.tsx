import { Skeleton } from "@/components/ui/skeleton";

export function DashboardLoading({
  showHeader = false,
}: {
  showHeader?: boolean;
}) {
  return (
    <div className="space-y-6" role="status" aria-label="Loading dashboard">
      {showHeader && (
        <>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Dashboard
          </h1>
          <Skeleton className="h-16 w-full rounded-xl" />
        </>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-20 rounded-xl" />
      <Skeleton className="h-60 rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-36 rounded-xl" />
        <Skeleton className="h-36 rounded-xl" />
      </div>
      <Skeleton className="h-36 rounded-xl" />
    </div>
  );
}
