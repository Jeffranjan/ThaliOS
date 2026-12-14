import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgSchema,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const authUsers = pgSchema("auth").table("users", {
  id: uuid("id").primaryKey(),
});
export const staffRole = pgEnum("staff_role", ["ADMIN", "CASHIER"]);

export const profiles = pgTable("profiles", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUsers.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  role: staffRole("role").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}).enableRLS();

export const restaurantSettings = pgTable("restaurant_settings", {
  id: smallint("id").primaryKey().default(1),
  restaurantName: text("restaurant_name").notNull(),
  legalBusinessName: text("legal_business_name"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  gstin: text("gstin"),
  currency: text("currency").notNull().default("INR"),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  invoicePrefix: text("invoice_prefix").notNull().default("INV"),
  defaultTaxRateBps: integer("default_tax_rate_bps"),
  defaultTaxInclusive: boolean("default_tax_inclusive")
    .notNull()
    .default(false),
  receiptPaperMm: smallint("receipt_paper_mm").notNull().default(80),
  receiptDefaultFormat: text("receipt_default_format", {
    enum: ["58mm", "80mm", "a4"],
  })
    .notNull()
    .default("80mm"),
  receiptHeader: text("receipt_header"),
  receiptFooter: text("receipt_footer"),
  roundingMode: text("rounding_mode", {
    enum: ["none", "nearest", "up", "down"],
  })
    .notNull()
    .default("none"),
  roundingIncrementPaise: integer("rounding_increment_paise"),
  billingTaxMode: text("billing_tax_mode", {
    enum: ["UNREGISTERED", "INTRA_STATE", "INTER_STATE"],
  }),
  packagingTaxRateBps: integer("packaging_tax_rate_bps"),
  packagingTaxInclusive: boolean("packaging_tax_inclusive"),
  deliveryTaxRateBps: integer("delivery_tax_rate_bps"),
  deliveryTaxInclusive: boolean("delivery_tax_inclusive"),
  cashEnabled: boolean("cash_enabled").notNull().default(true),
  upiEnabled: boolean("upi_enabled").notNull().default(true),
  cardEnabled: boolean("card_enabled").notNull().default(true),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}).enableRLS();

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorUserId: uuid("actor_user_id").references(() => authUsers.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("audit_logs_created_at_idx").on(table.createdAt.desc()),
    index("audit_logs_actor_idx").on(table.actorUserId, table.createdAt.desc()),
    index("audit_logs_entity_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt.desc(),
    ),
  ],
).enableRLS();
