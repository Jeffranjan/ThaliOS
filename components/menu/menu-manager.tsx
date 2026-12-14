"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  FolderPlus,
  ListFilter,
  Plus,
  Search,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  dietLabels,
  diets,
  formatPriceRange,
  type Category,
  type ItemListRow,
  type ItemQuery,
  type PageOf,
} from "@/lib/menu/model";
import { CategoryEditor } from "./category-editor";
import { ItemEditor } from "./item-editor";
import { MenuConfirm, MenuSelect } from "./editor-ui";
import {
  menuKeys,
  menuRequest,
  menuToast,
  messageFor,
  queryPath,
  useDebounced,
  useMenuMutation,
} from "./menu-client";

type Filters = Pick<
  ItemQuery,
  "archived" | "availability" | "sortBy" | "sortOrder"
> & { dietaryType?: ItemQuery["dietaryType"] };
const defaultFilters: Filters = {
  archived: "active",
  availability: "all",
  sortBy: "display",
  sortOrder: "asc",
};

type Editor =
  | { entity: "category"; id?: string }
  | { entity: "item"; id?: string; mode: "create" | "edit" | "view" };
type Confirmation = {
  entity: "category" | "item";
  id: string;
  name: string;
  archive: boolean;
  count?: number;
};

function Pages({
  page,
  size,
  total,
  onChange,
}: {
  page: number;
  size: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const last = Math.max(1, Math.ceil(total / size));
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        {total ? `Page ${page} of ${last} · ${total} results` : "0 results"}
      </span>
      <div className="flex gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label="Next page"
          disabled={page >= last}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function MenuManager() {
  const save = useMenuMutation();
  const [itemSearch, setItemSearch] = useState("");
  const [categorySearch, setCategorySearch] = useState("");
  const [category, setCategory] = useState<Pick<Category, "id" | "name">>();
  const [showCategories, setShowCategories] = useState(false);
  const [showArchivedCategories, setShowArchivedCategories] = useState(false);
  const [categoryPage, setCategoryPage] = useState(1);
  const [itemPage, setItemPage] = useState(1);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [editor, setEditor] = useState<Editor>();
  const [confirm, setConfirm] = useState<Confirmation>();

  const settledItem = useDebounced(itemSearch.trim());
  const settledCategory = useDebounced(categorySearch.trim());
  const categoryFilters = {
    search: settledCategory,
    archived: showArchivedCategories ? "archived" : "active",
    page: categoryPage,
    pageSize: 10,
  } as const;
  const itemFilters = {
    ...filters,
    search: settledItem,
    categoryId: category?.id,
    page: itemPage,
    pageSize: 20,
  };
  // Let identical list queries share an in-flight request across development remounts.
  const categoryList = useQuery({
    queryKey: menuKeys.categories(categoryFilters),
    queryFn: () =>
      menuRequest<PageOf<Category>>(queryPath("/categories", categoryFilters)),
    staleTime: 60_000,
  });
  const items = useQuery({
    queryKey: menuKeys.items(itemFilters),
    queryFn: () =>
      menuRequest<PageOf<ItemListRow>>(queryPath("/items", itemFilters)),
    staleTime: 60_000,
  });

  function chooseCategory(next?: Pick<Category, "id" | "name">) {
    setCategory(next);
    setItemPage(1);
  }

  function changeFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((previous) => ({ ...previous, [key]: value }));
    setItemPage(1);
  }

  function clearFilters() {
    setFilters(defaultFilters);
    setItemSearch("");
    chooseCategory();
  }

  async function runStatusChange(change: Confirmation) {
    try {
      const resource = change.entity === "item" ? "/items/" : "/categories/";
      await save.mutateAsync({
        path: resource + change.id + (change.archive ? "/archive" : "/restore"),
        ...(change.entity === "category" &&
          change.archive && { body: { confirmActiveItems: true } }),
      });
      toast.success(
        (change.entity === "item" ? "Menu item" : "Category") +
          (change.archive ? " archived" : " restored"),
      );
    } catch (error) {
      menuToast(error);
    }
  }

  async function toggle(item: ItemListRow, available: boolean) {
    try {
      await save.mutateAsync({
        path: "/items/" + item.id + "/availability",
        body: { isAvailable: available },
      });
      toast.success(
        available ? "Item marked available" : "Item marked unavailable",
      );
    } catch (error) {
      menuToast(error);
    }
  }

  const categoryRows = categoryList.data?.rows;
  const buttonsDisabled = save.isPending;

  return (
    <section className="grid min-w-0 gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Menu Management
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Manage categories, portion prices and what’s available to sell.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setEditor({ entity: "category" })}
          >
            <FolderPlus data-icon="inline-start" /> Add Category
          </Button>
          <Button onClick={() => setEditor({ entity: "item", mode: "create" })}>
            <Plus data-icon="inline-start" /> Add Item
          </Button>
        </div>
      </header>

      <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,13.5rem)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-2 xl:hidden">
          <label htmlFor="menu-category-filter" className="text-sm font-medium">
            Category
          </label>
          <div className="flex flex-wrap gap-2">
            <div className="min-w-40 flex-1">
              <MenuSelect
                id="menu-category-filter"
                value={category?.id ?? ""}
                onChange={(event) =>
                  chooseCategory(
                    categoryRows?.find((row) => row.id === event.target.value),
                  )
                }
              >
                <option value="">All items</option>
                {category &&
                  !categoryRows?.some((row) => row.id === category.id) && (
                    <option value={category.id}>{category.name}</option>
                  )}
                {categoryRows?.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
              </MenuSelect>
            </div>
            <Button
              variant="outline"
              size="lg"
              aria-expanded={showCategories}
              aria-controls="menu-categories"
              onClick={() => setShowCategories(!showCategories)}
            >
              Manage categories
            </Button>
          </div>
        </div>

        <Card
          id="menu-categories"
          className={cn(
            "min-w-0 gap-3 p-3 xl:flex",
            !showCategories && "hidden",
          )}
        >
          <h2 className="font-semibold">Categories</h2>
          <Input
            aria-label="Search categories"
            placeholder="Search categories"
            maxLength={100}
            value={categorySearch}
            onChange={(event) => {
              setCategorySearch(event.target.value);
              setCategoryPage(1);
            }}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showArchivedCategories}
              onChange={(event) => {
                setShowArchivedCategories(event.target.checked);
                setCategoryPage(1);
              }}
            />{" "}
            Archived categories
          </label>
          {categoryList.isPending && (
            <Skeleton
              role="status"
              aria-label="Loading categories"
              className="h-24"
            />
          )}
          {categoryList.isError && (
            <div role="alert" className="grid gap-2 text-sm">
              <p>{messageFor(categoryList.error)}</p>
              <Button
                variant="outline"
                onClick={() => void categoryList.refetch()}
              >
                Retry categories
              </Button>
            </div>
          )}
          {categoryList.data && (
            <>
              <div className="grid gap-1" aria-label="Menu categories">
                <Button
                  variant={category ? "ghost" : "secondary"}
                  className="justify-start"
                  aria-pressed={!category}
                  onClick={() => chooseCategory()}
                >
                  All items
                </Button>
                {categoryRows?.map((row) => (
                  <div key={row.id} className="flex min-w-0 items-center gap-1">
                    <Button
                      variant={category?.id === row.id ? "secondary" : "ghost"}
                      className="min-w-0 flex-1 justify-start"
                      title={row.name}
                      aria-pressed={category?.id === row.id}
                      onClick={() => chooseCategory(row)}
                    >
                      <span className="truncate">{row.name}</span>
                      <span
                        className="ml-auto tabular-nums text-muted-foreground"
                        aria-label={row.activeItemCount + " active items"}
                      >
                        {row.activeItemCount}
                      </span>
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={"Actions for " + row.name}
                        >
                          <Ellipsis />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() =>
                            setEditor({ entity: "category", id: row.id })
                          }
                        >
                          Edit category
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={buttonsDisabled}
                          onSelect={() =>
                            setConfirm({
                              entity: "category",
                              id: row.id,
                              name: row.name,
                              archive: !row.archivedAt,
                              count: row.activeItemCount,
                            })
                          }
                        >
                          {row.archivedAt
                            ? "Restore category"
                            : "Archive category"}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ))}
              </div>
              {categoryList.data.total === 0 && (
                <p className="text-sm text-muted-foreground">
                  No categories match.
                </p>
              )}
              {(categoryList.data.total > categoryFilters.pageSize ||
                categoryPage > 1) && (
                <Pages
                  page={categoryPage}
                  size={categoryFilters.pageSize}
                  total={categoryList.data.total}
                  onChange={setCategoryPage}
                />
              )}
            </>
          )}
        </Card>

        <div className="grid min-w-0 gap-3">
          <Card className="gap-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-48 flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3 left-3 size-4 text-muted-foreground"
                />
                <Input
                  aria-label="Search by item name or code"
                  placeholder="Search by item name or code"
                  className="h-10 pl-9"
                  maxLength={100}
                  value={itemSearch}
                  onChange={(event) => {
                    setItemSearch(event.target.value);
                    setItemPage(1);
                  }}
                />
              </div>
              <Button variant="ghost" onClick={clearFilters}>
                <ListFilter data-icon="inline-start" /> Clear filters
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
              <MenuSelect
                aria-label="Dietary type"
                value={filters.dietaryType ?? ""}
                onChange={(event) =>
                  changeFilter(
                    "dietaryType",
                    (event.target.value || undefined) as Filters["dietaryType"],
                  )
                }
              >
                <option value="">All diets</option>
                {diets.map((diet) => (
                  <option key={diet} value={diet}>
                    {dietLabels[diet]}
                  </option>
                ))}
              </MenuSelect>
              <MenuSelect
                aria-label="Availability filter"
                value={filters.availability}
                onChange={(event) =>
                  changeFilter(
                    "availability",
                    event.target.value as Filters["availability"],
                  )
                }
              >
                <option value="all">Any availability</option>
                <option value="available">Sellable</option>
                <option value="unavailable">Not sellable</option>
              </MenuSelect>
              <MenuSelect
                aria-label="Archived status"
                value={filters.archived}
                onChange={(event) =>
                  changeFilter(
                    "archived",
                    event.target.value as Filters["archived"],
                  )
                }
              >
                <option value="active">Active items</option>
                <option value="archived">Archived items</option>
                <option value="all">All statuses</option>
              </MenuSelect>
              <MenuSelect
                aria-label="Sort menu items"
                value={filters.sortBy + ":" + filters.sortOrder}
                onChange={(event) => {
                  const [sortBy, sortOrder] = event.target.value.split(":") as [
                    Filters["sortBy"],
                    Filters["sortOrder"],
                  ];
                  setFilters((previous) => ({
                    ...previous,
                    sortBy,
                    sortOrder,
                  }));
                  setItemPage(1);
                }}
              >
                <option value="display:asc">Display order</option>
                <option value="name:asc">Name A–Z</option>
                <option value="name:desc">Name Z–A</option>
                <option value="code:asc">Item code</option>
                <option value="updated:desc">Recently updated</option>
              </MenuSelect>
            </div>
          </Card>

          {items.isPending && (
            <div
              role="status"
              aria-label="Loading menu items"
              className="grid gap-2"
            >
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
          )}
          {items.isError && (
            <Card className="gap-3 p-5" role="alert">
              <p>{messageFor(items.error)}</p>
              <Button
                variant="outline"
                className="self-start"
                onClick={() => void items.refetch()}
              >
                Retry menu
              </Button>
            </Card>
          )}
          {items.isFetching && !items.isPending && (
            <p role="status" className="text-xs text-muted-foreground">
              Refreshing menu…
            </p>
          )}

          {items.data && !items.isError && (
            <>
              {items.data.rows.length ? (
                <Card className="min-w-0 gap-0 py-0">
                  <ul className="divide-y" aria-label="Menu items">
                    {items.data.rows.map((item) => (
                      <ItemRow
                        key={item.id}
                        item={item}
                        pending={buttonsDisabled}
                        onView={() =>
                          setEditor({
                            entity: "item",
                            id: item.id,
                            mode: "view",
                          })
                        }
                        onEdit={() =>
                          setEditor({
                            entity: "item",
                            id: item.id,
                            mode: "edit",
                          })
                        }
                        onToggle={(available) => {
                          void toggle(item, available);
                        }}
                        onArchive={() =>
                          setConfirm({
                            entity: "item",
                            id: item.id,
                            name: item.name,
                            archive: !item.archivedAt,
                          })
                        }
                      />
                    ))}
                  </ul>
                </Card>
              ) : (
                <Card>
                  <Empty>
                    <EmptyHeader>
                      <EmptyMedia variant="icon">
                        {filters.archived === "archived" ? (
                          <Archive />
                        ) : (
                          <Utensils />
                        )}
                      </EmptyMedia>
                      <EmptyTitle>
                        {settledItem ||
                        category ||
                        filters.dietaryType ||
                        filters.availability !== "all"
                          ? "No matching items"
                          : filters.archived === "archived"
                            ? "No archived items"
                            : "No active menu items"}
                      </EmptyTitle>
                      <EmptyDescription>
                        {itemPage > 1
                          ? "Go back a page to see the remaining results."
                          : settledItem ||
                              category ||
                              filters.archived !== "active" ||
                              filters.dietaryType ||
                              filters.availability !== "all"
                            ? "Change the search or filters to see other items."
                            : "Add a category and create your first menu item."}
                      </EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                </Card>
              )}
              <Pages
                page={itemPage}
                size={items.data.pageSize}
                total={items.data.total}
                onChange={setItemPage}
              />
            </>
          )}
        </div>
      </div>

      {editor?.entity === "category" && (
        <CategoryEditor id={editor.id} onClose={() => setEditor(undefined)} />
      )}
      {editor?.entity === "item" && (
        <ItemEditor
          id={editor.id}
          mode={editor.mode}
          initialCategory={category}
          onClose={() => setEditor(undefined)}
        />
      )}
      {confirm && (
        <MenuConfirm
          title={
            (confirm.archive ? "Archive " : "Restore ") + confirm.name + "?"
          }
          description={
            confirm.entity === "category"
              ? confirm.archive
                ? `This removes the category and its ${confirm.count ?? 0} active items from the sellable menu. Items will keep their individual status.`
                : "Items that are otherwise sellable will return to the menu. Individually archived items stay archived."
              : confirm.archive
                ? "This removes the item from the sellable menu and preserves its record."
                : "The item will return with its previous availability and portion settings."
          }
          action={confirm.archive ? "Archive" : "Restore"}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => {
            void runStatusChange(confirm);
          }}
        />
      )}
    </section>
  );
}

function ItemRow({
  item,
  pending,
  onView,
  onEdit,
  onToggle,
  onArchive,
}: {
  item: ItemListRow;
  pending: boolean;
  onView: () => void;
  onEdit: () => void;
  onToggle: (available: boolean) => void;
  onArchive: () => void;
}) {
  let status = "Available";
  if (item.archivedAt) status = "Archived";
  else if (item.categoryArchived) status = "Category archived";
  else if (!item.isAvailable) status = "Unavailable";
  else if (!item.taxCompatible) status = "Review tax setup";
  else if (!item.sellable) status = "No sellable portions";
  return (
    <li className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 transition-colors duration-150 hover:bg-muted/35 sm:px-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,0.8fr)_auto]">
      <div className="min-w-0">
        <button
          type="button"
          className="block max-w-full truncate text-left text-sm font-semibold hover:underline"
          title={item.name}
          onClick={onView}
        >
          {item.name}
        </button>
        <p className="break-words text-xs text-muted-foreground">
          {item.categoryName} · {item.code}
        </p>
      </div>
      <div className="order-3 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs lg:order-none">
        <Badge variant="outline">{dietLabels[item.dietaryType]}</Badge>
        <span className="text-muted-foreground">
          Tax{" "}
          {item.taxRateBps === null
            ? "inherits"
            : (item.taxRateBps / 100).toFixed(2) + "%"}
        </span>
      </div>
      <span
        className="order-4 min-w-0 break-words text-right text-sm font-medium tabular-nums lg:order-none lg:text-left"
        aria-label="Selling price"
      >
        {formatPriceRange(item.minPricePaise, item.maxPricePaise)}
      </span>
      <div className="flex min-w-0 items-center justify-end gap-2">
        {!item.archivedAt && (
          <Switch
            aria-label={"Availability for " + item.name}
            checked={item.isAvailable}
            disabled={pending}
            onCheckedChange={onToggle}
          />
        )}
        <span className="max-w-24 break-words text-xs text-muted-foreground">
          {status}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={"Actions for " + item.name}
            >
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onView}>View details</DropdownMenuItem>
            {!item.archivedAt && (
              <DropdownMenuItem onSelect={onEdit}>Edit item</DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={pending} onSelect={onArchive}>
              {item.archivedAt ? "Restore item" : "Archive item"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}
