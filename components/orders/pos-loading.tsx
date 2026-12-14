import { Skeleton } from "@/components/ui/skeleton";

export function PosLoading() {
  return (
    <div className="space-y-5" role="status" aria-label="Loading Point of Sale">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        Point of Sale
      </h1>
      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(19rem,0.78fr)] xl:grid-cols-[minmax(0,1fr)_minmax(23rem,0.58fr)]">
        <div className="space-y-4" aria-hidden="true">
          <Skeleton className="h-11 w-full" />
          <div className="flex gap-2">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-10 w-24" />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-4">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <Skeleton key={index} className="h-32" />
            ))}
          </div>
        </div>
        <section
          className="space-y-4 rounded-xl border bg-card p-4"
          aria-label="Current order"
        >
          <h2 className="font-semibold">Current order</h2>
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-11 w-full" />
        </section>
      </div>
    </div>
  );
}
