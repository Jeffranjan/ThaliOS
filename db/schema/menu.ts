import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const dietaryType = pgEnum("menu_dietary_type", [
  "VEG",
  "NON_VEG",
  "EGG",
]);
export const pricingType = pgEnum("menu_pricing_type", ["FIXED", "VARIANT"]);

function lifecycle() {
  return {
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", {
      withTimezone: true,
      mode: "string",
    }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  };
}

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description"),
    ...lifecycle(),
  },
  (t) => [
    check(
      "categories_name_check",
      sql`length(${t.name}) between 1 and 100 and ${t.name} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
    check("categories_sort_order_check", sql`${t.sortOrder} >= 0`),
    uniqueIndex("categories_active_name_idx")
      .on(sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    index("categories_display_idx").on(t.sortOrder, t.id),
  ],
).enableRLS();

export const menuItems = pgTable(
  "menu_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    code: text("code").notNull().unique("menu_items_code_key"),
    description: text("description"),
    dietaryType: dietaryType("dietary_type").notNull(),
    pricePaise: integer("price_paise"),
    pricingType: pricingType("pricing_type").notNull(),
    taxRateBps: integer("tax_rate_bps"),
    taxInclusive: boolean("tax_inclusive"),
    isAvailable: boolean("is_available").notNull().default(true),
    ...lifecycle(),
  },
  (t) => [
    check(
      "menu_items_name_check",
      sql`length(${t.name}) between 1 and 150 and ${t.name} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
    check(
      "menu_items_code_check",
      sql`${t.code} ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'`,
    ),
    check("menu_items_price_paise_check", sql`${t.pricePaise} >= 0`),
    check(
      "menu_items_tax_rate_bps_check",
      sql`${t.taxRateBps} between 0 and 10000`,
    ),
    check("menu_items_sort_order_check", sql`${t.sortOrder} >= 0`),
    check(
      "menu_items_pricing_check",
      sql`(${t.pricingType} = 'FIXED' and ${t.pricePaise} is not null) or (${t.pricingType} = 'VARIANT' and ${t.pricePaise} is null)`,
    ),
    index("menu_items_category_display_idx").on(
      t.categoryId,
      t.sortOrder,
      t.id,
    ),
    index("menu_items_availability_idx")
      .on(t.isAvailable, t.sortOrder, t.id)
      .where(sql`${t.archivedAt} is null`),
  ],
).enableRLS();

export const menuVariants = pgTable(
  "menu_item_variants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    menuItemId: uuid("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    pricePaise: integer("price_paise").notNull(),
    isAvailable: boolean("is_available").notNull().default(true),
    ...lifecycle(),
  },
  (t) => [
    check(
      "menu_item_variants_name_check",
      sql`length(${t.name}) between 1 and 100 and ${t.name} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
    check("menu_item_variants_price_paise_check", sql`${t.pricePaise} >= 0`),
    check("menu_item_variants_sort_order_check", sql`${t.sortOrder} >= 0`),
    uniqueIndex("menu_variants_active_name_idx")
      .on(t.menuItemId, sql`lower(${t.name})`)
      .where(sql`${t.archivedAt} is null`),
    index("menu_variants_item_display_idx").on(t.menuItemId, t.sortOrder, t.id),
  ],
).enableRLS();
