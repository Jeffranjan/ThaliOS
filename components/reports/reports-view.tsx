"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { useDebounced } from "@/components/menu/menu-client";
import { layoutSpring } from "@/lib/motion";
import { cn } from "cn";
import { orderMessage, orderTime } from "@/components/orders/order-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { paymentLabels, paymentMethods } from "@/lib/billing/model";
import { formatPrice } from "@/lib/menu/model";
import { orderTypeLabels } from "@/lib/orders/model";
import { formatShortBusinessDate } from "@/lib/reports/date-range";
import {
  DateRangeBar,
  isValidSelection,
  type DateSelection,
} from "./date-range-bar";
import {
  exportReportUrl,
  useCancellationReport,
  useCategoryReport,
  useItemReport,
  usePaymentReport,
  useSalesReport,
  useTaxReport,
} from "./report-client";
import { SalesTrendChart } from "./sales-trend-chart";

type ReportTab =
  | "overview"
  | "daily"
  | "items"
  | "categories"
  | "payments"
  | "taxes"
  | "cancellations";

const tabs: Array<{ id: ReportTab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "daily", label: "Daily Sales" },
  { id: "items", label: "Items" },
  { id: "categories", label: "Categories" },
  { id: "payments", label: "Payments" },
  { id: "taxes", label: "Taxes & Discounts" },
  { id: "cancellations", label: "Cancellations" },
];

const taxModeLabels = {
  UNREGISTERED: "Unregistered",
  INTRA_STATE: "Intra-state GST",
  INTER_STATE: "Inter-state IGST",
} as const;

export function ReportsView() {
  const [tab, setTab] = useState<ReportTab>("overview");
  const reportTabId = useId();
  const [selection, setSelection] = useState<DateSelection>({
    preset: "today",
  });

  // Daily pagination & sort
  const [dailyPage, setDailyPage] = useState(1);
  const [dailySortOrder, setDailySortOrder] = useState<"asc" | "desc">("desc");

  // Items filters
  const [itemSearch, setItemSearch] = useState("");
  const debouncedItemSearch = useDebounced(itemSearch);
  const [itemCategoryId, setItemCategoryId] = useState<string | undefined>();
  const [itemSortBy, setItemSortBy] = useState<
    "salesPaise" | "quantitySold" | "itemName"
  >("salesPaise");
  const [itemSortOrder, setItemSortOrder] = useState<"asc" | "desc">("desc");
  const [itemPage, setItemPage] = useState(1);

  // Categories sort
  const [categorySortBy, setCategorySortBy] = useState<
    "salesPaise" | "quantitySold" | "categoryName"
  >("salesPaise");
  const [categorySortOrder, setCategorySortOrder] = useState<"asc" | "desc">(
    "desc",
  );

  // Payments filter & pagination
  const [paymentMethod, setPaymentMethod] = useState<
    (typeof paymentMethods)[number] | undefined
  >();
  const [paymentPage, setPaymentPage] = useState(1);

  // Cancellations pagination
  const [cancellationPage, setCancellationPage] = useState(1);

  const valid = isValidSelection(selection);
  const { startDate, endDate } = selection;

  const salesQuery = useSalesReport(
    {
      startDate,
      endDate,
      sortOrder: dailySortOrder,
      page: dailyPage,
      pageSize: 31,
    },
    valid && (tab === "overview" || tab === "daily"),
  );
  const itemsQuery = useItemReport(
    {
      startDate,
      endDate,
      search: debouncedItemSearch || undefined,
      categoryId: itemCategoryId,
      sortBy: itemSortBy,
      sortOrder: itemSortOrder,
      page: itemPage,
      pageSize: 20,
    },
    valid && tab === "items",
  );
  const categoriesQuery = useCategoryReport(
    {
      startDate,
      endDate,
      sortBy: categorySortBy,
      sortOrder: categorySortOrder,
    },
    valid && tab === "categories",
  );
  const paymentsQuery = usePaymentReport(
    { startDate, endDate, paymentMethod, page: paymentPage, pageSize: 20 },
    valid && tab === "payments",
  );
  const taxesQuery = useTaxReport(
    startDate,
    endDate,
    valid && (tab === "overview" || tab === "taxes"),
  );
  const cancellationsQuery = useCancellationReport(
    { startDate, endDate, page: cancellationPage, pageSize: 20 },
    valid && tab === "cancellations",
  );

  function updateRange(next: DateSelection) {
    setSelection(next);
    setDailyPage(1);
    setItemPage(1);
    setPaymentPage(1);
    setCancellationPage(1);
    if (!isValidSelection(next))
      toast.error("Select a valid reporting date range up to 366 days.", {
        id: "reports-invalid-range",
      });
  }

  const activeFetching =
    (tab === "overview" && (salesQuery.isFetching || taxesQuery.isFetching)) ||
    (tab === "daily" && salesQuery.isFetching) ||
    (tab === "items" && itemsQuery.isFetching) ||
    (tab === "categories" && categoriesQuery.isFetching) ||
    (tab === "payments" && paymentsQuery.isFetching) ||
    (tab === "taxes" && taxesQuery.isFetching) ||
    (tab === "cancellations" && cancellationsQuery.isFetching);

  function refreshActive() {
    const run =
      tab === "overview"
        ? Promise.all([salesQuery.refetch(), taxesQuery.refetch()]).then(
            ([a, b]) => (a.isError ? a : b),
          )
        : tab === "daily"
          ? salesQuery.refetch()
          : tab === "items"
            ? itemsQuery.refetch()
            : tab === "categories"
              ? categoriesQuery.refetch()
              : tab === "payments"
                ? paymentsQuery.refetch()
                : tab === "taxes"
                  ? taxesQuery.refetch()
                  : cancellationsQuery.refetch();
    void run.then((res) => {
      if (res.isError)
        toast.error(orderMessage(res.error), { id: "reports-refresh" });
      else
        toast.success("Report refreshed.", {
          id: "reports-refresh",
          duration: 1500,
        });
    });
  }

  function exportHref(): string | null {
    if (!valid) return null;
    if (tab === "daily")
      return exportReportUrl("daily", {
        startDate,
        endDate,
        sortOrder: dailySortOrder,
      });
    if (tab === "items") {
      return exportReportUrl("items", {
        startDate,
        endDate,
        search: debouncedItemSearch || undefined,
        categoryId: itemCategoryId,
        sortBy: itemSortBy,
        sortOrder: itemSortOrder,
      });
    }
    if (tab === "categories") {
      return exportReportUrl("categories", {
        startDate,
        endDate,
        sortBy: categorySortBy,
        sortOrder: categorySortOrder,
      });
    }
    if (tab === "payments")
      return exportReportUrl("payments", { startDate, endDate, paymentMethod });
    if (tab === "taxes")
      return exportReportUrl("taxes", { startDate, endDate });
    if (tab === "cancellations")
      return exportReportUrl("cancellations", { startDate, endDate });
    return null;
  }

  const downloadHref = exportHref();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  async function downloadCsv(href: string) {
    setExporting(true);
    setExportError("");
    toast.info("Preparing CSV export…", {
      id: "reports-export",
      duration: 1500,
    });
    try {
      const response = await fetch(href);
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("text/csv")
      ) {
        const body = response.headers
          .get("content-type")
          ?.includes("application/json")
          ? await response.json()
          : null;
        throw new Error(
          body?.error?.message ??
            "The report could not be downloaded. Try again.",
        );
      }
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download =
        /filename="([^"]+)"/.exec(
          response.headers.get("content-disposition") ?? "",
        )?.[1] ?? "thalios-report.csv";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      toast.success("CSV report downloaded.", { id: "reports-export" });
    } catch (error) {
      const msg = orderMessage(error);
      setExportError(msg);
      toast.error(msg, { id: "reports-export" });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Sales &amp; Reports
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Finalized sales, item performance, payment collections, taxes, and
            cancellations.
          </p>
        </div>
        {downloadHref && (
          <Button
            variant="outline"
            disabled={exporting}
            onClick={() => void downloadCsv(downloadHref)}
          >
            <Download aria-hidden="true" />{" "}
            {exporting ? "Exporting…" : "Export CSV"}
          </Button>
        )}
      </header>
      {exportError && (
        <p role="alert" className="text-sm text-destructive">
          {exportError}
        </p>
      )}

      <DateRangeBar
        selection={selection}
        displayRange={
          (
            salesQuery.data ??
            itemsQuery.data ??
            categoriesQuery.data ??
            paymentsQuery.data ??
            taxesQuery.data ??
            cancellationsQuery.data
          )?.period
        }
        timezone={
          (
            salesQuery.data ??
            itemsQuery.data ??
            categoriesQuery.data ??
            paymentsQuery.data ??
            taxesQuery.data ??
            cancellationsQuery.data
          )?.period.timezone ?? "Asia/Kolkata"
        }
        refreshing={activeFetching}
        onChange={updateRange}
        onRefresh={refreshActive}
      />

      <nav
        aria-label="Report sections"
        role="tablist"
        className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-2"
      >
        {tabs.map((item) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              role="tab"
              type="button"
              aria-selected={selected}
              onClick={() => setTab(item.id)}
              className={cn(
                "relative inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-3 text-sm font-medium transition-[color,transform] duration-150 ease-out outline-none active:scale-[0.97] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                selected
                  ? "text-primary-foreground"
                  : "text-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              {selected && (
                <motion.span
                  layoutId={`${reportTabId}-tab`}
                  transition={layoutSpring}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-primary shadow-xs"
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {!valid ? (
        <p
          role="alert"
          className="rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          Select a valid reporting date range up to 366 days.
        </p>
      ) : (
        <>
          {tab === "overview" &&
            (salesQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : salesQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(salesQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void salesQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              salesQuery.data && (
                <div className="space-y-6">
                  <section
                    aria-label="Financial overview"
                    className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                  >
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Total Invoiced Sales
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {formatPrice(salesQuery.data.overview.totalSalesPaise)}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Pre-tax Sales
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {formatPrice(salesQuery.data.overview.preTaxSalesPaise)}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Completed Orders
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {salesQuery.data.overview.completedOrders}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        Avg bill{" "}
                        {formatPrice(salesQuery.data.overview.averageBillPaise)}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Payment Collections
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {formatPrice(salesQuery.data.overview.collectionsPaise)}
                      </p>
                    </div>
                  </section>

                  <section
                    aria-label="Financial reconciliation"
                    className="rounded-xl border bg-card p-4"
                  >
                    <h2 className="font-semibold">Financial reconciliation</h2>
                    <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Merchandise pre-tax (after discount)
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(
                            salesQuery.data.overview.merchandiseTaxablePaise,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Packaging &amp; delivery charges
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(
                            salesQuery.data.overview.packagingPaise +
                              salesQuery.data.overview.deliveryPaise,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Total tax (incl.{" "}
                          {formatPrice(
                            salesQuery.data.overview.includedTaxPaise,
                          )}
                          )
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(salesQuery.data.overview.taxPaise)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Round-off adjustment
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(salesQuery.data.overview.roundOffPaise)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Finalized discounts
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(salesQuery.data.overview.discountPaise)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Cancelled orders (excluded from sales)
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {salesQuery.data.overview.cancelledOrders} (
                          {formatPrice(
                            salesQuery.data.overview.cancelledSubtotalPaise,
                          )}
                          )
                        </dd>
                      </div>
                    </dl>
                  </section>

                  <SalesTrendChart
                    bucketMode={salesQuery.data.trend.bucketMode}
                    buckets={salesQuery.data.trend.buckets}
                  />
                </div>
              )
            ))}

          {tab === "daily" &&
            (salesQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : salesQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(salesQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void salesQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              salesQuery.data && (
                <div className="space-y-3">
                  <div className="flex justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDailySortOrder((order) =>
                          order === "desc" ? "asc" : "desc",
                        );
                        setDailyPage(1);
                      }}
                    >
                      Date order:{" "}
                      {dailySortOrder === "desc"
                        ? "Newest first"
                        : "Oldest first"}
                    </Button>
                  </div>
                  <div className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                        <tr>
                          {[
                            "Date",
                            "Completed Orders",
                            "Pre-tax Sales",
                            "Discounts",
                            "Tax",
                            "Round-off",
                            "Total Sales",
                            "Average Bill",
                          ].map((heading) => (
                            <th
                              key={heading}
                              scope="col"
                              className="px-3 py-3 font-medium whitespace-nowrap"
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {salesQuery.data.rows.length === 0 && (
                          <tr>
                            <td
                              colSpan={8}
                              className="p-8 text-center text-muted-foreground"
                            >
                              No finalized sales in this period.
                            </td>
                          </tr>
                        )}
                        {salesQuery.data.rows.map((row) => (
                          <tr key={row.businessDate}>
                            <th
                              scope="row"
                              className="px-3 py-3 font-medium whitespace-nowrap"
                            >
                              {formatShortBusinessDate(row.businessDate)}
                            </th>
                            <td className="px-3 py-3">{row.completedOrders}</td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.preTaxSalesPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.discountPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.taxPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.roundOffPaise)}
                            </td>
                            <td className="px-3 py-3 font-semibold whitespace-nowrap">
                              {formatPrice(row.totalSalesPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.averageBillPaise)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      {salesQuery.data.rows.length > 0 && (
                        <tfoot className="border-t bg-muted/30 font-semibold tabular-nums">
                          <tr>
                            <th scope="row" className="px-3 py-3">
                              Period total
                            </th>
                            <td className="px-3 py-3">
                              {salesQuery.data.overview.completedOrders}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                salesQuery.data.overview.preTaxSalesPaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                salesQuery.data.overview.discountPaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(salesQuery.data.overview.taxPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                salesQuery.data.overview.roundOffPaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                salesQuery.data.overview.totalSalesPaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                salesQuery.data.overview.averageBillPaise,
                              )}
                            </td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                      {salesQuery.data.total}{" "}
                      {salesQuery.data.total === 1 ? "day" : "days"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous daily sales page"
                        disabled={dailyPage <= 1}
                        onClick={() => setDailyPage(dailyPage - 1)}
                      >
                        <ChevronLeft />
                      </Button>
                      <span>Page {dailyPage}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next daily sales page"
                        disabled={
                          dailyPage * salesQuery.data.pageSize >=
                          salesQuery.data.total
                        }
                        onClick={() => setDailyPage(dailyPage + 1)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            ))}

          {tab === "items" && (
            <div className="space-y-4">
              <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="grid gap-1 text-xs font-medium">
                  Search item or code
                  <Input
                    placeholder="Item name or code"
                    value={itemSearch}
                    onChange={(event) => {
                      setItemSearch(event.target.value);
                      setItemPage(1);
                    }}
                  />
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Category
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={itemCategoryId ?? ""}
                    onChange={(event) => {
                      setItemCategoryId(event.target.value || undefined);
                      setItemPage(1);
                    }}
                  >
                    <option value="">All categories</option>
                    {itemsQuery.data?.categories.map((cat) => (
                      <option key={cat.categoryId} value={cat.categoryId}>
                        {cat.categoryName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Sort by
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={itemSortBy}
                    onChange={(event) => {
                      const next = event.target.value;
                      if (
                        next === "salesPaise" ||
                        next === "quantitySold" ||
                        next === "itemName"
                      ) {
                        setItemSortBy(next);
                        setItemPage(1);
                      }
                    }}
                  >
                    <option value="salesPaise">Item sales</option>
                    <option value="quantitySold">Quantity sold</option>
                    <option value="itemName">Item name</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs font-medium">
                  Direction
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={itemSortOrder}
                    onChange={(event) => {
                      setItemSortOrder(
                        event.target.value === "asc" ? "asc" : "desc",
                      );
                      setItemPage(1);
                    }}
                  >
                    <option value="desc">Highest / Z–A</option>
                    <option value="asc">Lowest / A–Z</option>
                  </select>
                </label>
              </div>

              {itemsQuery.isPending ? (
                <Skeleton className="h-64 rounded-xl" />
              ) : itemsQuery.isError ? (
                <div
                  role="alert"
                  className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
                >
                  <span>{orderMessage(itemsQuery.error)}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void itemsQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : (
                itemsQuery.data && (
                  <>
                    <p className="text-xs text-muted-foreground">
                      Item sales include item-level GST and discounts but
                      exclude order-level packaging, delivery charges, and
                      invoice round-off.
                    </p>
                    <div className="overflow-x-auto rounded-xl border bg-card">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                          <tr>
                            {[
                              "Item",
                              "Code",
                              "Category",
                              "Qty Sold",
                              "Discount",
                              "Taxable",
                              "Tax",
                              "Item Sales",
                            ].map((heading) => (
                              <th
                                key={heading}
                                scope="col"
                                className="px-3 py-3 font-medium whitespace-nowrap"
                              >
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y tabular-nums">
                          {itemsQuery.data.rows.length === 0 && (
                            <tr>
                              <td
                                colSpan={8}
                                className="p-8 text-center text-muted-foreground"
                              >
                                No sold items match these filters.
                              </td>
                            </tr>
                          )}
                          {itemsQuery.data.rows.map((row) => (
                            <tr key={row.menuItemId}>
                              <th scope="row" className="px-3 py-3 font-medium">
                                {row.itemName}
                              </th>
                              <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">
                                {row.itemCode}
                              </td>
                              <td className="px-3 py-3">{row.categoryName}</td>
                              <td className="px-3 py-3">{row.quantitySold}</td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.discountPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.taxablePaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.taxPaise)}
                              </td>
                              <td className="px-3 py-3 font-semibold whitespace-nowrap">
                                {formatPrice(row.salesPaise)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {itemsQuery.data.rows.length > 0 && (
                          <tfoot className="border-t bg-muted/30 font-semibold tabular-nums">
                            <tr>
                              <th scope="row" colSpan={3} className="px-3 py-3">
                                Filtered total
                              </th>
                              <td className="px-3 py-3">
                                {itemsQuery.data.totals.quantitySold}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(
                                  itemsQuery.data.totals.discountPaise,
                                )}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(
                                  itemsQuery.data.totals.taxablePaise,
                                )}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(itemsQuery.data.totals.taxPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(itemsQuery.data.totals.salesPaise)}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                      <span>
                        {itemsQuery.data.total}{" "}
                        {itemsQuery.data.total === 1 ? "item" : "items"}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Previous items page"
                          disabled={itemPage <= 1}
                          onClick={() => setItemPage(itemPage - 1)}
                        >
                          <ChevronLeft />
                        </Button>
                        <span>Page {itemPage}</span>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label="Next items page"
                          disabled={
                            itemPage * itemsQuery.data.pageSize >=
                            itemsQuery.data.total
                          }
                          onClick={() => setItemPage(itemPage + 1)}
                        >
                          <ChevronRight />
                        </Button>
                      </div>
                    </div>
                  </>
                )
              )}
            </div>
          )}

          {tab === "categories" &&
            (categoriesQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : categoriesQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(categoriesQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void categoriesQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              categoriesQuery.data && (
                <div className="space-y-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    <select
                      aria-label="Sort categories by"
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                      value={categorySortBy}
                      onChange={(event) => {
                        const next = event.target.value;
                        if (
                          next === "salesPaise" ||
                          next === "quantitySold" ||
                          next === "categoryName"
                        )
                          setCategorySortBy(next);
                      }}
                    >
                      <option value="salesPaise">Category sales</option>
                      <option value="quantitySold">Quantity sold</option>
                      <option value="categoryName">Category name</option>
                    </select>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setCategorySortOrder((o) =>
                          o === "desc" ? "asc" : "desc",
                        )
                      }
                    >
                      {categorySortOrder === "desc"
                        ? "Descending"
                        : "Ascending"}
                    </Button>
                  </div>
                  <div className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                        <tr>
                          {[
                            "Category",
                            "Distinct Sold Items",
                            "Qty Sold",
                            "Taxable",
                            "Tax",
                            "Category Sales",
                            "Share",
                          ].map((heading) => (
                            <th
                              key={heading}
                              scope="col"
                              className="px-3 py-3 font-medium whitespace-nowrap"
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {categoriesQuery.data.rows.length === 0 && (
                          <tr>
                            <td
                              colSpan={7}
                              className="p-8 text-center text-muted-foreground"
                            >
                              No category sales in this period.
                            </td>
                          </tr>
                        )}
                        {categoriesQuery.data.rows.map((row) => (
                          <tr key={row.categoryId}>
                            <th scope="row" className="px-3 py-3 font-medium">
                              {row.categoryName}
                            </th>
                            <td className="px-3 py-3">{row.distinctItems}</td>
                            <td className="px-3 py-3">{row.quantitySold}</td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.taxablePaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(row.taxPaise)}
                            </td>
                            <td className="px-3 py-3 font-semibold whitespace-nowrap">
                              {formatPrice(row.salesPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {(row.percentageBps / 100).toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      {categoriesQuery.data.rows.length > 0 && (
                        <tfoot className="border-t bg-muted/30 font-semibold tabular-nums">
                          <tr>
                            <th scope="row" colSpan={2} className="px-3 py-3">
                              Total item sales
                            </th>
                            <td className="px-3 py-3">
                              {categoriesQuery.data.totals.quantitySold}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                categoriesQuery.data.totals.taxablePaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                categoriesQuery.data.totals.taxPaise,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {formatPrice(
                                categoriesQuery.data.totals.salesPaise,
                              )}
                            </td>
                            <td className="px-3 py-3">100.0%</td>
                          </tr>
                        </tfoot>
                      )}
                    </table>
                  </div>
                </div>
              )
            ))}

          {tab === "payments" &&
            (paymentsQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : paymentsQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(paymentsQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void paymentsQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              paymentsQuery.data && (
                <div className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {paymentsQuery.data.summary.map((row) => (
                      <div
                        key={row.method}
                        className="rounded-xl border bg-card p-4 text-sm"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {paymentLabels[row.method]}
                          </span>
                          <Badge variant="outline">
                            {(row.percentageBps / 100).toFixed(1)}%
                          </Badge>
                        </div>
                        <p className="mt-1 text-xl font-semibold tabular-nums">
                          {formatPrice(row.amountPaise)}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                          {row.recordCount} payment records
                        </p>
                        {row.method === "CASH" && row.recordCount > 0 && (
                          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                            Cash received {formatPrice(row.cashTenderedPaise)} ·
                            Change {formatPrice(row.changePaise)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {paymentsQuery.data.totalRecordCount} payment records
                      across {paymentsQuery.data.distinctPaidOrders} paid orders
                      (split payments create multiple records per order).
                    </p>
                    <select
                      aria-label="Filter by payment method"
                      className="h-9 rounded-md border bg-background px-2 text-sm"
                      value={paymentMethod ?? ""}
                      onChange={(event) => {
                        const found = paymentMethods.find(
                          (m) => m === event.target.value,
                        );
                        setPaymentMethod(found);
                        setPaymentPage(1);
                      }}
                    >
                      <option value="">All methods</option>
                      {paymentMethods.map((m) => (
                        <option key={m} value={m}>
                          {paymentLabels[m]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                        <tr>
                          {[
                            "Recorded",
                            "Invoice",
                            "Order",
                            "Method",
                            "Applied",
                            "Cash Tender / Change",
                            "Reference",
                            "Cashier",
                          ].map((heading) => (
                            <th
                              key={heading}
                              scope="col"
                              className="px-3 py-3 font-medium whitespace-nowrap"
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {paymentsQuery.data.rows.length === 0 && (
                          <tr>
                            <td
                              colSpan={8}
                              className="p-8 text-center text-muted-foreground"
                            >
                              No payments recorded in this period.
                            </td>
                          </tr>
                        )}
                        {paymentsQuery.data.rows.map((row) => (
                          <tr key={row.id}>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {orderTime(
                                row.recordedAt,
                                paymentsQuery.data.period.timezone,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <Link
                                href={"/invoices/" + row.invoiceId}
                                className="font-medium text-primary underline-offset-4 hover:underline"
                              >
                                {row.invoiceNumber}
                              </Link>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <Link
                                href={"/orders/" + row.orderId}
                                className="underline-offset-4 hover:underline"
                              >
                                {row.orderNumber}
                              </Link>
                            </td>
                            <td className="px-3 py-3">
                              {paymentLabels[row.method]}
                            </td>
                            <td className="px-3 py-3 font-semibold whitespace-nowrap">
                              {formatPrice(row.amountPaise)}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-xs text-muted-foreground">
                              {row.cashTenderedPaise === null
                                ? "—"
                                : `${formatPrice(row.cashTenderedPaise)} / ${formatPrice(row.changePaise ?? 0)}`}
                            </td>
                            <td className="px-3 py-3 text-xs text-muted-foreground">
                              {row.reference ?? "—"}
                            </td>
                            <td className="px-3 py-3">
                              {row.recordedByName ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                      {paymentsQuery.data.total}{" "}
                      {paymentsQuery.data.total === 1 ? "payment" : "payments"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous payments page"
                        disabled={paymentPage <= 1}
                        onClick={() => setPaymentPage(paymentPage - 1)}
                      >
                        <ChevronLeft />
                      </Button>
                      <span>Page {paymentPage}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next payments page"
                        disabled={
                          paymentPage * paymentsQuery.data.pageSize >=
                          paymentsQuery.data.total
                        }
                        onClick={() => setPaymentPage(paymentPage + 1)}
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            ))}

          {tab === "taxes" &&
            (taxesQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : taxesQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(taxesQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void taxesQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              taxesQuery.data && (
                <div className="space-y-6">
                  <section aria-label="Tax summary" className="space-y-3">
                    <div className="rounded-xl border bg-muted/30 p-3 text-xs text-muted-foreground">
                      <strong>GST Summary (operational only):</strong>{" "}
                      Summarizes persisted historical tax components across
                      finalized items and taxable charges. This is not a
                      statutory GST return or GSTR filing tool.
                    </div>
                    <div className="overflow-x-auto rounded-xl border bg-card">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                          <tr>
                            {[
                              "Tax Treatment",
                              "Rate",
                              "Taxable Value",
                              "CGST",
                              "SGST",
                              "IGST",
                              "Total Tax",
                            ].map((heading) => (
                              <th
                                key={heading}
                                scope="col"
                                className="px-3 py-3 font-medium whitespace-nowrap"
                              >
                                {heading}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y tabular-nums">
                          {taxesQuery.data.rows.length === 0 && (
                            <tr>
                              <td
                                colSpan={7}
                                className="p-8 text-center text-muted-foreground"
                              >
                                No tax records in this period.
                              </td>
                            </tr>
                          )}
                          {taxesQuery.data.rows.map((row) => (
                            <tr key={`${row.taxMode}:${row.rateBps}`}>
                              <th scope="row" className="px-3 py-3 font-medium">
                                {taxModeLabels[row.taxMode]}
                              </th>
                              <td className="px-3 py-3">
                                {(row.rateBps / 100).toFixed(2)}%
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.taxablePaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.cgstPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.sgstPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(row.igstPaise)}
                              </td>
                              <td className="px-3 py-3 font-semibold whitespace-nowrap">
                                {formatPrice(row.taxPaise)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {taxesQuery.data.rows.length > 0 && (
                          <tfoot className="border-t bg-muted/30 font-semibold tabular-nums">
                            <tr>
                              <th scope="row" colSpan={2} className="px-3 py-3">
                                Reconciled total (incl.{" "}
                                {formatPrice(
                                  taxesQuery.data.totals.includedTaxPaise,
                                )}{" "}
                                + excl.{" "}
                                {formatPrice(
                                  taxesQuery.data.totals.additionalTaxPaise,
                                )}
                                )
                              </th>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(
                                  taxesQuery.data.totals.taxablePaise,
                                )}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(taxesQuery.data.totals.cgstPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(taxesQuery.data.totals.sgstPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(taxesQuery.data.totals.igstPaise)}
                              </td>
                              <td className="px-3 py-3 whitespace-nowrap">
                                {formatPrice(taxesQuery.data.totals.taxPaise)}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </section>

                  <section
                    aria-label="Discount summary"
                    className="space-y-3 rounded-xl border bg-card p-4"
                  >
                    <h2 className="font-semibold">
                      Discount summary (finalized invoices)
                    </h2>
                    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Total finalized discounts
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(
                            taxesQuery.data.discounts.totalDiscountPaise,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Discounted orders
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {taxesQuery.data.discounts.discountedOrders} of{" "}
                          {taxesQuery.data.discounts.completedOrders}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Average per discounted order
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {formatPrice(
                            taxesQuery.data.discounts.averageDiscountPaise,
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Share of merchandise subtotal
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {(
                            taxesQuery.data.discounts.discountRateBps / 100
                          ).toFixed(2)}
                          %
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Fixed discounts
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {taxesQuery.data.discounts.byKind.FIXED.count} (
                          {formatPrice(
                            taxesQuery.data.discounts.byKind.FIXED
                              .discountPaise,
                          )}
                          )
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Percentage discounts
                        </dt>
                        <dd className="font-semibold tabular-nums">
                          {taxesQuery.data.discounts.byKind.PERCENTAGE.count} (
                          {formatPrice(
                            taxesQuery.data.discounts.byKind.PERCENTAGE
                              .discountPaise,
                          )}
                          )
                        </dd>
                      </div>
                    </dl>
                  </section>
                </div>
              )
            ))}

          {tab === "cancellations" &&
            (cancellationsQuery.isPending ? (
              <Skeleton className="h-64 rounded-xl" />
            ) : cancellationsQuery.isError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                <span>{orderMessage(cancellationsQuery.error)}</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void cancellationsQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : (
              cancellationsQuery.data && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Cancelled Orders
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {cancellationsQuery.data.summary.cancelledOrders}
                      </p>
                    </div>
                    <div className="rounded-xl border bg-card p-4">
                      <p className="text-xs text-muted-foreground">
                        Cancelled Order Subtotal (unpaid orders; not refunds)
                      </p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">
                        {formatPrice(
                          cancellationsQuery.data.summary
                            .cancelledSubtotalPaise,
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border bg-card">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                        <tr>
                          {[
                            "Cancelled At",
                            "Order",
                            "Type",
                            "Cancelled Subtotal",
                            "Reason",
                            "Cancelled By",
                          ].map((heading) => (
                            <th
                              key={heading}
                              scope="col"
                              className="px-3 py-3 font-medium whitespace-nowrap"
                            >
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y tabular-nums">
                        {cancellationsQuery.data.rows.length === 0 && (
                          <tr>
                            <td
                              colSpan={6}
                              className="p-8 text-center text-muted-foreground"
                            >
                              No cancelled orders in this period.
                            </td>
                          </tr>
                        )}
                        {cancellationsQuery.data.rows.map((row) => (
                          <tr key={row.id}>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {orderTime(
                                row.cancelledAt,
                                cancellationsQuery.data.period.timezone,
                              )}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <Link
                                href={"/orders/" + row.id}
                                className="font-medium text-primary underline-offset-4 hover:underline"
                              >
                                {row.orderNumber}
                              </Link>
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              {orderTypeLabels[row.orderType]}
                            </td>
                            <td className="px-3 py-3 font-semibold whitespace-nowrap">
                              {formatPrice(row.subtotalPaise)}
                            </td>
                            <td className="max-w-xs px-3 py-3 break-words">
                              {row.cancellationReason}
                            </td>
                            <td className="px-3 py-3">
                              {row.cancellerName ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>
                      {cancellationsQuery.data.total}{" "}
                      {cancellationsQuery.data.total === 1
                        ? "cancellation"
                        : "cancellations"}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous cancellations page"
                        disabled={cancellationPage <= 1}
                        onClick={() =>
                          setCancellationPage(cancellationPage - 1)
                        }
                      >
                        <ChevronLeft />
                      </Button>
                      <span>Page {cancellationPage}</span>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next cancellations page"
                        disabled={
                          cancellationPage * cancellationsQuery.data.pageSize >=
                          cancellationsQuery.data.total
                        }
                        onClick={() =>
                          setCancellationPage(cancellationPage + 1)
                        }
                      >
                        <ChevronRight />
                      </Button>
                    </div>
                  </div>
                </div>
              )
            ))}
        </>
      )}
    </div>
  );
}
