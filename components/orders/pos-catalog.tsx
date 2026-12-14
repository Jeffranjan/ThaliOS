
"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers, Plus, RefreshCw, Search } from "lucide-react";
import { menuKeys, menuRequest } from "@/components/menu/menu-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { formatPrice, formatPriceRange, type CatalogItem, type MenuCatalog } from "@/lib/menu/model";
import { catalogSnapshot, type OrderSnapshot } from "@/lib/orders/model";

const dietLabels = { VEG: "Veg", NON_VEG: "Non-veg", EGG: "Egg" };
const dietColors = {
  VEG: "bg-emerald-600 dark:bg-emerald-400",
  NON_VEG: "bg-rose-600 dark:bg-rose-400",
  EGG: "bg-amber-500 dark:bg-amber-300",
};

export function useSellableCatalog() {
  return useQuery({ queryKey: menuKeys.catalog(), queryFn: () => menuRequest<MenuCatalog>("/catalog") });
}

export function PosCatalog({ catalog, disabled, onAdd }: {
  catalog: ReturnType<typeof useSellableCatalog>;
  disabled: boolean;
  onAdd: (snapshot: OrderSnapshot) => void;
}) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategory] = useState("");
  const [portion, setPortion] = useState<{ categoryId: string; itemId: string } | null>(null);
  const categories = catalog.data?.categories ?? [];
  const active = categories.some((category) => category.id === categoryId) ? categoryId : "";
  const term = search.trim().toLowerCase();
  const shown = categories.filter((category) => !active || active === category.id)
    .flatMap((category) => category.items.filter((item) =>
      item.name.toLowerCase().includes(term) || item.code.toLowerCase().includes(term)
    ).map((item) => ({ category, item })));
  const portionCategory = categories.find((category) => category.id === portion?.categoryId);
  const portionItem = portionCategory?.items.find((item) => item.id === portion?.itemId);

  function price(item: CatalogItem) {
    if (item.pricingType === "FIXED") return formatPrice(item.pricePaise);
    const prices = item.variants.map((variant) => variant.pricePaise);
    return formatPriceRange(Math.min(...prices), Math.max(...prices));
  }

  return <section aria-label="Sellable menu" className="min-w-0 space-y-4">
    <div className="flex gap-2">
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search menu" placeholder="Search item name or code" className="h-11 bg-card pl-10" />
      </div>
      <Button type="button" variant="outline" size="icon" className="size-11 bg-card" onClick={() => void catalog.refetch()} disabled={catalog.isFetching}
        aria-label="Refresh menu"><RefreshCw aria-hidden="true" className={catalog.isFetching ? "animate-spin" : ""} /></Button>
    </div>
    {categories.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Menu categories">
      <Button variant={!active ? "default" : "outline"} className="min-h-10" aria-pressed={!active} onClick={() => setCategory("")}>All items</Button>
      {categories.map((category) => <Button key={category.id} variant={active === category.id ? "default" : "outline"}
        className="min-h-10" aria-pressed={active === category.id} onClick={() => setCategory(category.id)}>{category.name}</Button>)}
    </div>}
    {catalog.isPending ? <div role="status" aria-label="Loading menu" className="grid grid-cols-2 gap-3 xl:grid-cols-3">
      {[0, 1, 2, 3, 4, 5].map((index) => <Skeleton className="h-28" key={index} />)}
    </div> : <>
      {catalog.isError && <p role="alert" className="rounded-lg border border-destructive/30 p-4 text-sm text-destructive">The menu could not be refreshed. Use Refresh menu to try again.</p>}
      {shown.length === 0 && !catalog.isError && <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
        {categories.length ? "No items match your search." : "There are no sellable menu items."}
      </p>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-4">
        {shown.map(({ category, item }) => <button type="button" key={item.id} disabled={disabled}
          onClick={() => item.pricingType === "FIXED" ? onAdd(catalogSnapshot(category, item, null)) : setPortion({ categoryId: category.id, itemId: item.id })}
          className="group flex min-h-32 min-w-0 flex-col items-start justify-between gap-3 rounded-xl border bg-card p-3.5 text-left shadow-xs outline-none hover:border-primary/50 hover:bg-accent/55 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:p-4">
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span aria-hidden="true" className={"size-2 rounded-full " + dietColors[item.dietaryType]} />{dietLabels[item.dietaryType]}
            </span>
            <span className="mt-1.5 block break-words leading-snug font-semibold">{item.name}</span>
          </span>
          <span className="flex w-full flex-wrap items-center justify-between gap-1 text-sm font-semibold tabular-nums">
            {price(item)}
            {item.pricingType === "VARIANT" ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Layers className="size-3.5" /> Portions</span>
              : <Plus className="size-4 text-primary" aria-hidden="true" />}
          </span>
        </button>)}
      </div>
    </>}
    <Sheet open={portion !== null} onOpenChange={(open) => { if (!open) setPortion(null); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader><SheetTitle>{portionItem?.name ?? "Select a portion"}</SheetTitle>
          <SheetDescription>Choose a portion to add to the order.</SheetDescription></SheetHeader>
        <div className="grid gap-2 px-4 pb-4">
          {portionCategory && portionItem?.pricingType === "VARIANT" ? portionItem.variants.map((variant) =>
            <Button key={variant.id} variant="outline" className="h-12 justify-between" disabled={disabled}
              onClick={() => { onAdd(catalogSnapshot(portionCategory, portionItem, variant)); setPortion(null); }}>
              {variant.name} <span className="tabular-nums">{formatPrice(variant.pricePaise)}</span>
            </Button>) : <p className="text-sm text-muted-foreground">This item is no longer available.</p>}
        </div>
      </SheetContent>
    </Sheet>
  </section>;
}
