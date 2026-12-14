import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { profiles } from "./foundation";
import type { Adjustments } from "@/lib/billing/model";
import { categories, dietaryType, menuItems, menuVariants } from "./menu";

export const orderType = pgEnum("order_type", [
  "DINE_IN",
  "TAKEAWAY",
  "DELIVERY",
]);
export const orderStatus = pgEnum("order_status", [
  "OPEN",
  "COMPLETED",
  "CANCELLED",
]);
export const orderNumberSequence = pgSequence("order_number_seq");

function timestamps() {
  return {
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  };
}

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderNumber: text("order_number")
      .notNull()
      .unique("orders_order_number_key"),
    orderType: orderType("order_type").notNull(),
    status: orderStatus("status").notNull().default("OPEN"),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    notes: text("notes"),
    subtotalPaise: integer("subtotal_paise").notNull(),
    version: integer("version").notNull().default(0),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    cancelledBy: uuid("cancelled_by").references(() => profiles.id, {
      onDelete: "restrict",
    }),
    cancellationReason: text("cancellation_reason"),
    cancelledAt: timestamp("cancelled_at", {
      withTimezone: true,
      mode: "string",
    }),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "string",
    }),
    ...timestamps(),
    createKey: uuid("create_key").notNull(),
    createHash: text("create_hash").notNull(),
    createResponse: jsonb("create_response"),
    billingAdjustments: jsonb("billing_adjustments").$type<Adjustments>(),
  },
  (t) => [
    unique("orders_create_key").on(t.createdBy, t.createKey),
    check(
      "orders_amount_version_check",
      sql`${t.subtotalPaise} >= 0 and ${t.version} >= 0`,
    ),
    check(
      "orders_cancellation_check",
      sql`(
    (${t.status} = 'CANCELLED' and ${t.cancelledBy} is not null and ${t.cancelledAt} is not null
      and ${t.cancellationReason} is not null and length(btrim(${t.cancellationReason})) > 0)
    or (${t.status} <> 'CANCELLED' and ${t.cancelledBy} is null and ${t.cancelledAt} is null and ${t.cancellationReason} is null)
  )`,
    ),
    check(
      "orders_completion_check",
      sql`(${t.status} = 'COMPLETED') = (${t.completedAt} is not null)`,
    ),
    check(
      "orders_billing_adjustments_check",
      sql`jsonb_typeof(${t.billingAdjustments}) = 'object'`,
    ),
    index("orders_created_idx").on(t.createdAt.desc(), t.id.desc()),
    index("orders_status_created_idx").on(
      t.status,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("orders_type_created_idx").on(
      t.orderType,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    index("orders_creator_created_idx").on(t.createdBy, t.createdAt.desc()),
    index("orders_cancelled_at_idx")
      .on(t.cancelledAt.desc(), t.id.desc())
      .where(sql`${t.status} = 'CANCELLED'`),
    index("orders_open_created_idx")
      .on(t.createdAt.asc())
      .where(sql`${t.status} = 'OPEN'`),
  ],
).enableRLS();

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    menuItemId: uuid("menu_item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "restrict" }),
    menuItemVariantId: uuid("menu_item_variant_id").references(
      () => menuVariants.id,
      { onDelete: "restrict" },
    ),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    itemName: text("item_name").notNull(),
    itemCode: text("item_code").notNull(),
    categoryName: text("category_name").notNull(),
    variantName: text("variant_name"),
    dietaryType: dietaryType("dietary_type").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    quantity: integer("quantity").notNull(),
    lineSubtotalPaise: integer("line_subtotal_paise").notNull(),
    taxRateBps: integer("tax_rate_bps"),
    taxInclusive: boolean("tax_inclusive"),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull(),
    ...timestamps(),
  },
  (t) => [
    check(
      "order_items_quantity_amount_check",
      sql`${t.quantity} between 1 and 999 and ${t.unitPricePaise} >= 0
    and ${t.lineSubtotalPaise} = ${t.unitPricePaise}::bigint * ${t.quantity} and ${t.sortOrder} >= 0`,
    ),
    check("order_items_tax_check", sql`${t.taxRateBps} between 0 and 10000`),
    check(
      "order_items_variant_check",
      sql`(${t.menuItemVariantId} is null) = (${t.variantName} is null)`,
    ),
    index("order_items_order_idx").on(t.orderId, t.sortOrder, t.id),
  ],
).enableRLS();
