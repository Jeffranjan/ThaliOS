import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { InvoiceSnapshot } from "@/lib/billing/model";
import { profiles } from "./foundation";
import { orders } from "./orders";

export const paymentMethod = pgEnum("payment_method", ["CASH", "UPI", "CARD"]);

export const invoiceCounters = pgTable(
  "invoice_counters",
  {
    financialYear: integer("financial_year").primaryKey(),
    lastValue: integer("last_value").notNull(),
  },
  (t) => [
    check(
      "invoice_counters_financial_year_check",
      sql`${t.financialYear} between 2000 and 9998`,
    ),
    check(
      "invoice_counters_last_value_check",
      sql`${t.lastValue} between 1 and 999999`,
    ),
  ],
).enableRLS();

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .unique("invoices_order_id_key")
      .references(() => orders.id, { onDelete: "restrict" }),
    invoiceNumber: text("invoice_number")
      .notNull()
      .unique("invoices_invoice_number_key"),
    issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    grandTotalPaise: integer("grand_total_paise").notNull(),
    snapshot: jsonb("snapshot").$type<InvoiceSnapshot>().notNull(),
    settlementKey: uuid("settlement_key").notNull(),
    settlementHash: text("settlement_hash").notNull(),
  },
  (t) => [
    unique("invoices_actor_key").on(t.createdBy, t.settlementKey),
    check(
      "invoices_number_check",
      sql`${t.invoiceNumber} ~ '^[A-Za-z0-9]{1,4}-[0-9]{4}-[0-9]{6}$'`,
    ),
    check("invoices_hash_check", sql`${t.settlementHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "invoices_total_check",
      sql`${t.grandTotalPaise} >= 0 and jsonb_typeof(${t.snapshot}) = 'object'
    and (${t.snapshot} ->> 'schemaVersion') is not distinct from '1'
    and (${t.snapshot} #>> '{bill,totals,grandTotalPaise}') is not distinct from ${t.grandTotalPaise}::text`,
    ),
    index("invoices_issued_idx").on(t.issuedAt.desc(), t.id.desc()),
  ],
).enableRLS();

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    position: smallint("position").notNull(),
    method: paymentMethod("method").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    reference: text("reference"),
    cashTenderedPaise: integer("cash_tendered_paise"),
    changePaise: integer("change_paise"),
    recordedBy: uuid("recorded_by")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    unique("payments_invoice_position_key").on(t.invoiceId, t.position),
    check("payments_position_check", sql`${t.position} between 0 and 11`),
    check("payments_amount_paise_check", sql`${t.amountPaise} > 0`),
    check(
      "payments_tender_check",
      sql`(
    (${t.method} = 'CASH' and ${t.cashTenderedPaise} is not null and ${t.cashTenderedPaise} >= ${t.amountPaise}
      and ${t.changePaise} is not null and ${t.changePaise} = ${t.cashTenderedPaise} - ${t.amountPaise} and ${t.reference} is null)
    or (${t.method} <> 'CASH' and ${t.cashTenderedPaise} is null and ${t.changePaise} is null)
  )`,
    ),
    index("payments_recorded_method_idx").on(
      t.recordedAt.desc(),
      t.method,
      t.id.desc(),
    ),
  ],
).enableRLS();
