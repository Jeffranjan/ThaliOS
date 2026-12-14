import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
} from "drizzle-orm";
import {
  categories,
  menuItems,
  menuVariants,
  restaurantSettings,
} from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import {
  effectiveTax,
  type CategoryQuery,
  type ItemQuery,
  type MenuCatalog,
  type CatalogItem,
} from "./model";

const readSnapshot = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;
const itemCount =
  sql<number>`(select count(*) from public.menu_items where category_id = ${categories.id} and archived_at is null)`.mapWith(
    Number,
  );
const availableVariant = sql`exists (
  select 1 from public.menu_item_variants
  where menu_item_id = ${menuItems.id} and archived_at is null and is_available
)`;
const effectiveRate = sql`coalesce(${menuItems.taxRateBps}, ${restaurantSettings.defaultTaxRateBps})`;
const taxCompatible = sql<boolean>`case
  when ${restaurantSettings.billingTaxMode} is null then true
  when ${restaurantSettings.billingTaxMode} = 'UNREGISTERED' then coalesce(${effectiveRate}, 0) = 0
  else ${effectiveRate} is not null and (
    ${effectiveRate} = 0 or coalesce(${menuItems.taxInclusive}, ${restaurantSettings.defaultTaxInclusive}) is not null
  )
end`;
const sellable = sql<boolean>`(
  ${menuItems.archivedAt} is null and ${menuItems.isAvailable} and ${categories.archivedAt} is null
  and ${taxCompatible}
  and ((${menuItems.pricingType} = 'FIXED' and ${menuItems.pricePaise} is not null and not exists (
         select 1 from public.menu_item_variants where menu_item_id = ${menuItems.id} and archived_at is null
       ))
       or (${menuItems.pricingType} = 'VARIANT' and ${availableVariant}))
)`;
const minimumVariant = sql<
  number | null
>`(select min(price_paise) from public.menu_item_variants where menu_item_id = ${menuItems.id} and archived_at is null)`;
const maximumVariant = sql<
  number | null
>`(select max(price_paise) from public.menu_item_variants where menu_item_id = ${menuItems.id} and archived_at is null)`;
const categoryFields = {
  ...getTableColumns(categories),
  activeItemCount: itemCount,
};
const itemFields = {
  ...getTableColumns(menuItems),
  categoryName: categories.name,
  categoryArchived: sql<boolean>`${categories.archivedAt} is not null`,
  taxCompatible,
  sellable,
  minPricePaise: sql<
    number | null
  >`case when ${menuItems.pricingType} = 'FIXED' then ${menuItems.pricePaise} else ${minimumVariant} end`,
  maxPricePaise: sql<
    number | null
  >`case when ${menuItems.pricingType} = 'FIXED' then ${menuItems.pricePaise} else ${maximumVariant} end`,
};

function likePattern(value: string) {
  return "%" + value.replace(/[\\%_]/g, "\\$&") + "%";
}

function archiveFilter(
  field: typeof menuItems.archivedAt | typeof categories.archivedAt,
  value: CategoryQuery["archived"],
) {
  if (value === "active") return isNull(field);
  if (value === "archived") return isNotNull(field);
}

export async function listCategories(input: CategoryQuery) {
  const where = and(
    archiveFilter(categories.archivedAt, input.archived),
    input.search
      ? ilike(categories.name, likePattern(input.search))
      : undefined,
  );
  const order = input.sortOrder === "asc" ? asc : desc;
  const column =
    input.sortBy === "name"
      ? sql`lower(${categories.name})`
      : categories.sortOrder;
  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select(categoryFields)
      .from(categories)
      .where(where)
      .orderBy(order(column), asc(categories.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);
    const [totals] = await tx
      .select({ total: count() })
      .from(categories)
      .where(where);
    return {
      rows,
      page: input.page,
      pageSize: input.pageSize,
      total: totals.total,
    };
  }, readSnapshot);
}

export async function getCategory(id: string) {
  const [row] = await getDb()
    .select(categoryFields)
    .from(categories)
    .where(eq(categories.id, id));
  if (!row)
    throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category was not found.");
  return row;
}

export async function listItems(input: ItemQuery) {
  const search = input.search && likePattern(input.search);
  const where = and(
    archiveFilter(menuItems.archivedAt, input.archived),
    search
      ? or(ilike(menuItems.name, search), ilike(menuItems.code, search))
      : undefined,
    input.categoryId ? eq(menuItems.categoryId, input.categoryId) : undefined,
    input.dietaryType
      ? eq(menuItems.dietaryType, input.dietaryType)
      : undefined,
    input.availability === "available"
      ? sellable
      : input.availability === "unavailable"
        ? not(sellable)
        : undefined,
  );
  const order = input.sortOrder === "asc" ? asc : desc;
  const columns = {
    display: menuItems.sortOrder,
    name: sql`lower(${menuItems.name})`,
    code: menuItems.code,
    updated: menuItems.updatedAt,
  };

  return getDb().transaction(async (tx) => {
    const rows = await tx
      .select(itemFields)
      .from(menuItems)
      .innerJoin(categories, eq(menuItems.categoryId, categories.id))
      .leftJoin(restaurantSettings, eq(restaurantSettings.id, 1))
      .where(where)
      .orderBy(order(columns[input.sortBy]), asc(menuItems.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);
    const [totals] = await tx
      .select({ total: count() })
      .from(menuItems)
      .innerJoin(categories, eq(menuItems.categoryId, categories.id))
      .leftJoin(restaurantSettings, eq(restaurantSettings.id, 1))
      .where(where);
    return {
      rows,
      page: input.page,
      pageSize: input.pageSize,
      total: totals.total,
    };
  }, readSnapshot);
}

export async function getItem(id: string) {
  return getDb().transaction(async (tx) => {
    const [item] = await tx
      .select(itemFields)
      .from(menuItems)
      .innerJoin(categories, eq(menuItems.categoryId, categories.id))
      .leftJoin(restaurantSettings, eq(restaurantSettings.id, 1))
      .where(eq(menuItems.id, id));
    if (!item)
      throw new ApiError(404, "ITEM_NOT_FOUND", "Menu item was not found.");
    const variants = await tx
      .select()
      .from(menuVariants)
      .where(eq(menuVariants.menuItemId, id))
      .orderBy(asc(menuVariants.sortOrder), asc(menuVariants.id));
    return { ...item, variants };
  }, readSnapshot);
}

export async function getCatalog(
  db: Pick<ReturnType<typeof getDb>, "select"> = getDb(),
  itemIds?: string[],
): Promise<MenuCatalog> {
  const rows = await db
    .select({
      item: menuItems,
      category: {
        id: categories.id,
        name: categories.name,
        description: categories.description,
        sortOrder: categories.sortOrder,
      },
      variant: {
        id: menuVariants.id,
        name: menuVariants.name,
        pricePaise: menuVariants.pricePaise,
        sortOrder: menuVariants.sortOrder,
      },
      rateBps: restaurantSettings.defaultTaxRateBps,
      inclusive: restaurantSettings.defaultTaxInclusive,
    })
    .from(menuItems)
    .innerJoin(categories, eq(menuItems.categoryId, categories.id))
    .leftJoin(
      menuVariants,
      and(
        eq(menuVariants.menuItemId, menuItems.id),
        isNull(menuVariants.archivedAt),
        eq(menuVariants.isAvailable, true),
      ),
    )
    .leftJoin(restaurantSettings, eq(restaurantSettings.id, 1))
    .where(and(sellable, itemIds ? inArray(menuItems.id, itemIds) : undefined))
    .orderBy(
      asc(categories.sortOrder),
      asc(categories.id),
      asc(menuItems.sortOrder),
      asc(menuItems.id),
      asc(menuVariants.sortOrder),
      asc(menuVariants.id),
    );

  const groups = new Map<string, MenuCatalog["categories"][number]>();
  const items = new Map<string, CatalogItem>();
  for (const { item, category, variant, rateBps, inclusive } of rows) {
    let record = items.get(item.id);
    if (!record) {
      const base = {
        id: item.id,
        code: item.code,
        name: item.name,
        description: item.description,
        dietaryType: item.dietaryType,
        sortOrder: item.sortOrder,
        tax: effectiveTax(item.taxRateBps, item.taxInclusive, {
          rateBps,
          inclusive,
        }),
      };
      if (item.pricingType === "FIXED" && item.pricePaise !== null) {
        record = {
          ...base,
          pricingType: "FIXED",
          pricePaise: item.pricePaise,
          variants: [],
        };
      } else if (item.pricingType === "VARIANT" && variant) {
        record = {
          ...base,
          pricingType: "VARIANT",
          pricePaise: null,
          variants: [],
        };
      } else {
        throw new Error("Catalog query returned invalid pricing.");
      }
      items.set(item.id, record);
      const group = groups.get(category.id);
      if (group) group.items.push(record);
      else groups.set(category.id, { ...category, items: [record] });
    }
    if (record.pricingType === "VARIANT" && variant)
      record.variants.push(variant);
  }
  return { categories: [...groups.values()] };
}
