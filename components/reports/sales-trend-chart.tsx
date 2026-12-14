"use client";

import { useState } from "react";
import { formatPrice } from "@/lib/menu/model";
import type { BucketMode } from "@/lib/reports/date-range";
import type { TrendBucket } from "@/lib/reports/model";

const modeTitles: Record<BucketMode, string> = {
  hour: "Hourly sales trend",
  day: "Daily sales trend",
  month: "Monthly sales trend",
};

export function SalesTrendChart({
  bucketMode,
  buckets,
}: {
  bucketMode: BucketMode;
  buckets: TrendBucket[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const maxSales = Math.max(0, ...buckets.map((bucket) => bucket.salesPaise));
  const totalSales = buckets.reduce(
    (sum, bucket) => sum + bucket.salesPaise,
    0,
  );
  const active = buckets.find((bucket) => bucket.key === selectedKey) ?? null;

  return (
    <section
      aria-label={modeTitles[bucketMode]}
      className="space-y-3 rounded-xl border bg-card p-4"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="font-semibold">{modeTitles[bucketMode]}</h2>
          <p className="text-xs text-muted-foreground">
            Finalized invoice totals by issuance time
          </p>
        </div>
        <p
          className="text-xs text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          {active
            ? `${active.label}: ${formatPrice(active.salesPaise)} (${active.orderCount} ${active.orderCount === 1 ? "order" : "orders"})`
            : `Peak bucket: ${formatPrice(maxSales)}`}
        </p>
      </header>

      {totalSales === 0 ? (
        <div className="grid h-44 place-items-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">
          No finalized sales in this period.
        </div>
      ) : (
        <div className="space-y-2">
          <div
            className="flex h-44 items-end gap-1 border-b border-border pb-1"
            role="list"
            aria-label="Sales buckets"
          >
            {buckets.map((bucket, index) => {
              const heightPct =
                maxSales > 0
                  ? Math.max(
                      bucket.salesPaise > 0 ? 4 : 0,
                      Math.round((bucket.salesPaise / maxSales) * 100),
                    )
                  : 0;
              const showLabel =
                buckets.length <= 12 ||
                index === 0 ||
                index === buckets.length - 1 ||
                (bucketMode === "hour"
                  ? index % 4 === 0
                  : index % Math.ceil(buckets.length / 8) === 0);

              return (
                <div
                  key={bucket.key}
                  role="listitem"
                  className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1"
                >
                  <button
                    type="button"
                    aria-label={`${bucket.label}: ${formatPrice(bucket.salesPaise)}, ${bucket.orderCount} orders`}
                    title={`${bucket.label}: ${formatPrice(bucket.salesPaise)} (${bucket.orderCount} orders)`}
                    onMouseEnter={() => setSelectedKey(bucket.key)}
                    onFocus={() => setSelectedKey(bucket.key)}
                    className="flex h-full w-full items-end justify-center rounded-t focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span
                      style={{ height: `${heightPct}%` }}
                      className={
                        "block w-full max-w-8 rounded-t transition-[height,background-color] duration-200 ease-out " +
                        (bucket.salesPaise > 0
                          ? selectedKey === bucket.key
                            ? "bg-chart-1"
                            : "bg-chart-1/80 hover:bg-chart-1"
                          : "bg-muted/60")
                      }
                    />
                  </button>
                  <span className="h-4 text-[10px] text-muted-foreground whitespace-nowrap">
                    {showLabel ? bucket.label : ""}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
            <span>{buckets[0]?.label}</span>
            <span>Select or hover a bar for bucket details</span>
            <span>{buckets[buckets.length - 1]?.label}</span>
          </div>
        </div>
      )}
    </section>
  );
}
