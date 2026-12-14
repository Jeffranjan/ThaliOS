"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers, Plus, RefreshCw, Search } from "lucide-react";
import { motion } from "motion/react";
import { catalogOptions } from "@/components/menu/menu-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatPrice,
  formatPriceRange,
  type CatalogItem,
  type MenuCatalog,
} from "@/lib/menu/model";
import { layoutSpring } from "@/lib/motion";
import { catalogSnapshot, type OrderSnapshot } from "@/lib/orders/model";
import { cn } from "cn";

const dietLabels = { VEG: "Veg", NON_VEG: "Non-veg", EGG: "Egg" };
const dietColors = {
  VEG: "bg-emerald-600 dark:bg-emerald-400",
  NON_VEG: "bg-rose-600 dark:bg-rose-400",
  EGG: "bg-amber-500 dark:bg-amber-300",
};
const emptyCategories: MenuCatalog["categories"] = [];

export function useSellableCatalog() {
  return useQuery(catalogOptions());
}

export function PosCatalog({
  catalog,
  disabled,
  onAdd,
}: {
  catalog: ReturnType<typeof useSellableCatalog>;
  disabled: boolean;
  onAdd: (snapshot: OrderSnapshot) => void;
}) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategory] = useState("");
  const [portion, setPortion] = useState<{
    categoryId: string;
    itemId: string;
  } | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const addedTimerRef = useRef<number | null>(null);
  const categoryNavId = useId();
  const categories = catalog.data?.categories ?? emptyCategories;
  const active = categories.some((category) => category.id === categoryId)
    ? categoryId
    : "";
  const term = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      categories
        .filter((category) => !active || active === category.id)
        .flatMap((category) =>
          category.items
            .filter(
              (item) =>
                item.name.toLowerCase().includes(term) ||
                item.code.toLowerCase().includes(term),
            )
            .map((item) => ({ category, item })),
        ),
    [active, categories, term],
  );
  const portionCategory = categories.find(
    (category) => category.id === portion?.categoryId,
  );
  const portionItem = portionCategory?.items.find(
    (item) => item.id === portion?.itemId,
  );

  useEffect(
    () => () => {
      if (addedTimerRef.current !== null)
        window.clearTimeout(addedTimerRef.current);
    },
    [],
  );

  function addWithFeedback(snapshot: OrderSnapshot) {
    onAdd(snapshot);
    setJustAddedId(snapshot.menuItemId);
    if (addedTimerRef.current !== null)
      window.clearTimeout(addedTimerRef.current);
    addedTimerRef.current = window.setTimeout(() => {
      setJustAddedId(null);
    }, 240);
  }

  function price(item: CatalogItem) {
    if (item.pricingType === "FIXED") return formatPrice(item.pricePaise);
    const prices = item.variants.map((variant) => variant.pricePaise);
    return formatPriceRange(Math.min(...prices), Math.max(...prices));
  }

  return (
    <section aria-label="Sellable menu" className="min-w-0 space-y-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search menu"
            placeholder="Search item name or code"
            className="h-11 bg-card pl-10 dark:bg-[#1b1917]"
          />
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 bg-card"
          onClick={() => void catalog.refetch()}
          disabled={catalog.isFetching}
          aria-label="Refresh menu"
        >
          <RefreshCw
            aria-hidden="true"
            className={catalog.isFetching ? "animate-spin" : ""}
          />
        </Button>
      </div>
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2" aria-label="Menu categories">
          {[{ id: "", name: "All items" }, ...categories].map((category) => {
            const selected = active === category.id;
            return (
              <button
                key={category.id || "all"}
                type="button"
                aria-pressed={selected}
                onClick={() => setCategory(category.id)}
                className={cn(
                  "relative inline-flex min-h-10 cursor-pointer items-center justify-center rounded-md border px-4 py-2 text-sm font-medium transition-[color,border-color,background-color,box-shadow,transform] duration-150 ease-out outline-none active:scale-[0.97] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  selected
                    ? "border-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-foreground shadow-xs hover:border-foreground/25 hover:bg-accent hover:text-accent-foreground",
                )}
              >
                {selected && (
                  <motion.span
                    layoutId={`${categoryNavId}-active`}
                    transition={layoutSpring}
                    aria-hidden="true"
                    className="absolute inset-0 rounded-[inherit] bg-primary"
                  />
                )}
                <span className="relative z-10">{category.name}</span>
              </button>
            );
          })}
        </div>
      )}
      {catalog.isPending ? (
        <div
          role="status"
          aria-label="Loading menu"
          className="grid grid-cols-2 gap-3 xl:grid-cols-3"
        >
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <Skeleton className="h-28" key={index} />
          ))}
        </div>
      ) : (
        <>
          {catalog.isError && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive"
            >
              The menu could not be refreshed. Use Refresh menu to try again.
            </p>
          )}
          {shown.length === 0 && !catalog.isError && (
            <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
              {categories.length
                ? "No items match your search."
                : "There are no sellable menu items."}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-4">
            {shown.map(({ category, item }) => {
              const flashed = justAddedId === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  disabled={disabled}
                  onClick={() =>
                    item.pricingType === "FIXED"
                      ? addWithFeedback(catalogSnapshot(category, item, null))
                      : setPortion({ categoryId: category.id, itemId: item.id })
                  }
                  className={cn(
                    "group flex min-h-32 min-w-0 cursor-pointer flex-col items-start justify-between gap-3 rounded-xl border bg-card p-3.5 text-left shadow-xs transition-[background-color,border-color,box-shadow,transform] duration-150 ease-out outline-none select-none hover:border-primary/50 hover:bg-accent/65 hover:shadow-sm active:scale-[0.975] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100 sm:p-4",
                    flashed &&
                      "border-primary bg-accent/80 shadow-sm ring-2 ring-primary/30 dark:bg-sidebar-accent",
                  )}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span
                        aria-hidden="true"
                        className={
                          "size-2 rounded-full " + dietColors[item.dietaryType]
                        }
                      />
                      {dietLabels[item.dietaryType]}
                    </span>
                    <span className="mt-1.5 block break-words leading-snug font-semibold">
                      {item.name}
                    </span>
                  </span>
                  <span className="flex w-full flex-wrap items-center justify-between gap-1 text-sm font-semibold tabular-nums">
                    {price(item)}
                    {item.pricingType === "VARIANT" ? (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors duration-150 group-hover:text-foreground">
                        <Layers className="size-3.5 transition-transform duration-150 group-hover:scale-105" />{" "}
                        Portions
                      </span>
                    ) : (
                      <Plus
                        className={cn(
                          "size-4 text-primary transition-transform duration-150 ease-out group-hover:scale-110 group-active:scale-95",
                          flashed && "scale-125",
                        )}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <Sheet
        open={portion !== null}
        onOpenChange={(open) => {
          if (!open) setPortion(null);
        }}
      >
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{portionItem?.name ?? "Select a portion"}</SheetTitle>
            <SheetDescription>
              Choose a portion to add to the order.
            </SheetDescription>
          </SheetHeader>
          <div className="grid gap-2 px-4 pb-4">
            {portionCategory && portionItem?.pricingType === "VARIANT" ? (
              portionItem.variants.map((variant) => (
                <Button
                  key={variant.id}
                  variant="outline"
                  className="h-12 justify-between hover:border-primary/50"
                  disabled={disabled}
                  onClick={() => {
                    addWithFeedback(
                      catalogSnapshot(portionCategory, portionItem, variant),
                    );
                    setPortion(null);
                  }}
                >
                  {variant.name}{" "}
                  <span className="tabular-nums">
                    {formatPrice(variant.pricePaise)}
                  </span>
                </Button>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                This item is no longer available.
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
