import "server-only";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  auditLogs,
  invoiceCounters,
  profiles,
  restaurantSettings,
} from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { invoiceNumber, invoiceYear } from "@/lib/billing/calculate";
import type { paymentMethods } from "@/lib/billing/model";
import type { PrintFormat } from "@/lib/billing/print";
import type {
  AuditLogResponse,
  BillingSettingsInput,
  GeneralSettingsInput,
  PaymentSettingsInput,
  ReceiptSettingsInput,
  RestaurantSettingsState,
  TaxSettingsInput,
} from "./model";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const readOnlyTx = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;

export function enabledPaymentMethods(
  setting: Pick<
    typeof restaurantSettings.$inferSelect,
    "cashEnabled" | "upiEnabled" | "cardEnabled"
  >,
) {
  const list: Array<(typeof paymentMethods)[number]> = [];
  if (setting.cashEnabled) list.push("CASH");
  if (setting.upiEnabled) list.push("UPI");
  if (setting.cardEnabled) list.push("CARD");
  return list;
}

function resolveDefaultFormat(
  setting: Pick<
    typeof restaurantSettings.$inferSelect,
    "receiptDefaultFormat" | "receiptPaperMm"
  >,
): PrintFormat {
  if (
    setting.receiptDefaultFormat === "58mm" ||
    setting.receiptDefaultFormat === "80mm" ||
    setting.receiptDefaultFormat === "a4"
  ) {
    return setting.receiptDefaultFormat;
  }
  return setting.receiptPaperMm === 58 ? "58mm" : "80mm";
}

async function buildState(tx: Tx): Promise<RestaurantSettingsState> {
  const [setting] = await tx
    .select()
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  const [ops] = await tx.execute<{ has_ops: boolean }>(sql`
    select (exists (select 1 from public.orders) or exists (select 1 from public.invoices)) as has_ops
  `);
  const timezone = setting?.timezone ?? "Asia/Kolkata";
  const prefix = setting?.invoicePrefix ?? "INV";
  const year = invoiceYear(new Date(), timezone);
  const [counter] = await tx
    .select({ lastValue: invoiceCounters.lastValue })
    .from(invoiceCounters)
    .where(eq(invoiceCounters.financialYear, year));
  const nextCounter = Math.min(999_999, (counter?.lastValue ?? 0) + 1);
  const nextNumberPreview = /^[A-Za-z0-9]{1,4}$/.test(prefix)
    ? invoiceNumber(prefix, year, nextCounter)
    : `${prefix}-${String(year % 100).padStart(2, "0")}${String((year + 1) % 100).padStart(2, "0")}-000001`;

  return {
    configured: Boolean(setting),
    hasOperationalTransactions: Boolean(ops?.has_ops),
    invoicePreview: { financialYear: year, prefix, nextNumberPreview },
    settings: setting
      ? {
          version: setting.version,
          restaurantName: setting.restaurantName,
          legalBusinessName: setting.legalBusinessName,
          address: setting.address,
          phone: setting.phone,
          email: setting.email,
          gstin: setting.gstin,
          currency: setting.currency,
          timezone: setting.timezone,
          invoicePrefix: setting.invoicePrefix,
          defaultTaxRateBps: setting.defaultTaxRateBps,
          defaultTaxInclusive: setting.defaultTaxInclusive,
          receiptPaperMm: setting.receiptPaperMm,
          receiptDefaultFormat: resolveDefaultFormat(setting),
          receiptHeader: setting.receiptHeader,
          receiptFooter: setting.receiptFooter,
          roundingMode: setting.roundingMode,
          roundingIncrementPaise: setting.roundingIncrementPaise,
          billingTaxMode: setting.billingTaxMode,
          packagingTaxRateBps: setting.packagingTaxRateBps,
          packagingTaxInclusive: setting.packagingTaxInclusive,
          deliveryTaxRateBps: setting.deliveryTaxRateBps,
          deliveryTaxInclusive: setting.deliveryTaxInclusive,
          cashEnabled: setting.cashEnabled,
          upiEnabled: setting.upiEnabled,
          cardEnabled: setting.cardEnabled,
          enabledMethods: enabledPaymentMethods(setting),
          updatedAt: setting.updatedAt.toISOString(),
        }
      : null,
  };
}

export function getSettingsState(): Promise<RestaurantSettingsState> {
  return getDb().transaction((tx) => buildState(tx), readOnlyTx);
}

async function lockExistingSettings(tx: Tx, expectedVersion: number) {
  const [current] = await tx
    .select()
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1))
    .for("update");
  if (!current) {
    throw new ApiError(
      409,
      "SETTINGS_GENERAL_REQUIRED",
      "Save your General restaurant profile before updating other settings.",
    );
  }
  if (current.version !== expectedVersion) {
    throw new ApiError(
      409,
      "VERSION_CONFLICT",
      "Someone else updated restaurant settings. Reload settings before saving.",
    );
  }
  return current;
}

export function updateGeneralSettings(
  actorId: string,
  input: GeneralSettingsInput,
): Promise<RestaurantSettingsState> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(restaurantSettings)
      .where(eq(restaurantSettings.id, 1))
      .for("update");
    if (!current) {
      if (input.version !== null && input.version !== 0) {
        throw new ApiError(
          409,
          "VERSION_CONFLICT",
          "Settings were not initialized with that version. Reload and try again.",
        );
      }
      await tx.insert(restaurantSettings).values({
        id: 1,
        restaurantName: input.restaurantName,
        legalBusinessName: input.legalBusinessName,
        address: input.address,
        phone: input.phone,
        email: input.email,
        invoicePrefix: "TH",
        version: 1,
      });
      await tx.insert(auditLogs).values({
        actorUserId: actorId,
        action: "RESTAURANT_PROFILE_UPDATED",
        entityType: "restaurant_settings",
        entityId: "1",
        metadata: { initialized: true, restaurantName: input.restaurantName },
      });
      return buildState(tx);
    }

    if (input.version !== current.version) {
      throw new ApiError(
        409,
        "VERSION_CONFLICT",
        "Someone else updated restaurant settings. Reload settings before saving.",
      );
    }
    if (
      current.billingTaxMode &&
      current.billingTaxMode !== "UNREGISTERED" &&
      !input.address
    ) {
      throw new ApiError(
        400,
        "GENERAL_ADDRESS_REQUIRED",
        "Address is required while GST-registered billing is active.",
      );
    }

    await tx
      .update(restaurantSettings)
      .set({
        restaurantName: input.restaurantName,
        legalBusinessName: input.legalBusinessName,
        address: input.address,
        phone: input.phone,
        email: input.email,
        version: current.version + 1,
      })
      .where(eq(restaurantSettings.id, 1));

    await tx.insert(auditLogs).values({
      actorUserId: actorId,
      action: "RESTAURANT_PROFILE_UPDATED",
      entityType: "restaurant_settings",
      entityId: "1",
      metadata: {
        before: {
          restaurantName: current.restaurantName,
          legalBusinessName: current.legalBusinessName,
          phone: current.phone,
          email: current.email,
        },
        after: {
          restaurantName: input.restaurantName,
          legalBusinessName: input.legalBusinessName,
          phone: input.phone,
          email: input.email,
        },
      },
    });
    return buildState(tx);
  });
}

export function updateTaxSettings(
  actorId: string,
  input: TaxSettingsInput,
): Promise<RestaurantSettingsState> {
  return getDb().transaction(async (tx) => {
    const current = await lockExistingSettings(tx, input.version);
    if (input.billingTaxMode !== "UNREGISTERED" && !current.address) {
      throw new ApiError(
        400,
        "GENERAL_ADDRESS_REQUIRED",
        "Save your restaurant address in General Settings before enabling GST-registered billing.",
      );
    }

    await tx
      .update(restaurantSettings)
      .set({
        billingTaxMode: input.billingTaxMode,
        gstin: input.gstin,
        defaultTaxRateBps: input.defaultTaxRateBps,
        defaultTaxInclusive: input.defaultTaxInclusive,
        packagingTaxRateBps: input.packagingTaxRateBps,
        packagingTaxInclusive: input.packagingTaxInclusive,
        deliveryTaxRateBps: input.deliveryTaxRateBps,
        deliveryTaxInclusive: input.deliveryTaxInclusive,
        version: current.version + 1,
      })
      .where(eq(restaurantSettings.id, 1));

    await tx.insert(auditLogs).values({
      actorUserId: actorId,
      action: "TAX_SETTINGS_UPDATED",
      entityType: "restaurant_settings",
      entityId: "1",
      metadata: {
        before: {
          billingTaxMode: current.billingTaxMode,
          gstin: current.gstin,
          defaultTaxRateBps: current.defaultTaxRateBps,
          defaultTaxInclusive: current.defaultTaxInclusive,
          packagingTaxRateBps: current.packagingTaxRateBps,
          packagingTaxInclusive: current.packagingTaxInclusive,
          deliveryTaxRateBps: current.deliveryTaxRateBps,
          deliveryTaxInclusive: current.deliveryTaxInclusive,
        },
        after: {
          billingTaxMode: input.billingTaxMode,
          gstin: input.gstin,
          defaultTaxRateBps: input.defaultTaxRateBps,
          defaultTaxInclusive: input.defaultTaxInclusive,
          packagingTaxRateBps: input.packagingTaxRateBps,
          packagingTaxInclusive: input.packagingTaxInclusive,
          deliveryTaxRateBps: input.deliveryTaxRateBps,
          deliveryTaxInclusive: input.deliveryTaxInclusive,
        },
      },
    });
    return buildState(tx);
  });
}

export function updateBillingSettings(
  actorId: string,
  input: BillingSettingsInput,
): Promise<RestaurantSettingsState> {
  return getDb().transaction(async (tx) => {
    const current = await lockExistingSettings(tx, input.version);

    await tx
      .update(restaurantSettings)
      .set({
        invoicePrefix: input.invoicePrefix,
        roundingMode: input.roundingMode,
        roundingIncrementPaise: input.roundingIncrementPaise,
        version: current.version + 1,
      })
      .where(eq(restaurantSettings.id, 1));

    const entries: Array<typeof auditLogs.$inferInsert> = [];
    if (current.invoicePrefix !== input.invoicePrefix) {
      entries.push({
        actorUserId: actorId,
        action: "INVOICE_PREFIX_UPDATED",
        entityType: "restaurant_settings",
        entityId: "1",
        metadata: { before: current.invoicePrefix, after: input.invoicePrefix },
      });
    }
    if (
      current.roundingMode !== input.roundingMode ||
      current.roundingIncrementPaise !== input.roundingIncrementPaise ||
      !entries.length
    ) {
      entries.push({
        actorUserId: actorId,
        action: "BILLING_SETTINGS_UPDATED",
        entityType: "restaurant_settings",
        entityId: "1",
        metadata: {
          before: {
            invoicePrefix: current.invoicePrefix,
            roundingMode: current.roundingMode,
            roundingIncrementPaise: current.roundingIncrementPaise,
          },
          after: {
            invoicePrefix: input.invoicePrefix,
            roundingMode: input.roundingMode,
            roundingIncrementPaise: input.roundingIncrementPaise,
          },
        },
      });
    }
    await tx.insert(auditLogs).values(entries);
    return buildState(tx);
  });
}

export function updateReceiptSettings(
  actorId: string,
  input: ReceiptSettingsInput,
): Promise<RestaurantSettingsState> {
  return getDb().transaction(async (tx) => {
    const current = await lockExistingSettings(tx, input.version);
    const receiptPaperMm = input.receiptDefaultFormat === "58mm" ? 58 : 80;

    await tx
      .update(restaurantSettings)
      .set({
        receiptDefaultFormat: input.receiptDefaultFormat,
        receiptPaperMm,
        receiptHeader: input.receiptHeader,
        receiptFooter: input.receiptFooter,
        version: current.version + 1,
      })
      .where(eq(restaurantSettings.id, 1));

    await tx.insert(auditLogs).values({
      actorUserId: actorId,
      action: "RECEIPT_SETTINGS_UPDATED",
      entityType: "restaurant_settings",
      entityId: "1",
      metadata: {
        before: {
          receiptDefaultFormat: resolveDefaultFormat(current),
          hasHeader: Boolean(current.receiptHeader),
          hasFooter: Boolean(current.receiptFooter),
        },
        after: {
          receiptDefaultFormat: input.receiptDefaultFormat,
          hasHeader: Boolean(input.receiptHeader),
          hasFooter: Boolean(input.receiptFooter),
        },
      },
    });
    return buildState(tx);
  });
}

export function updatePaymentSettings(
  actorId: string,
  input: PaymentSettingsInput,
): Promise<RestaurantSettingsState> {
  return getDb().transaction(async (tx) => {
    const current = await lockExistingSettings(tx, input.version);

    await tx
      .update(restaurantSettings)
      .set({
        cashEnabled: input.cashEnabled,
        upiEnabled: input.upiEnabled,
        cardEnabled: input.cardEnabled,
        version: current.version + 1,
      })
      .where(eq(restaurantSettings.id, 1));

    await tx.insert(auditLogs).values({
      actorUserId: actorId,
      action: "PAYMENT_SETTINGS_UPDATED",
      entityType: "restaurant_settings",
      entityId: "1",
      metadata: {
        before: {
          cashEnabled: current.cashEnabled,
          upiEnabled: current.upiEnabled,
          cardEnabled: current.cardEnabled,
        },
        after: {
          cashEnabled: input.cashEnabled,
          upiEnabled: input.upiEnabled,
          cardEnabled: input.cardEnabled,
        },
      },
    });
    return buildState(tx);
  });
}

export function listAuditLogs(input: {
  action: string;
  actorId?: string;
  page: number;
  pageSize: number;
}): Promise<AuditLogResponse> {
  return getDb().transaction(async (tx) => {
    const [setting] = await tx
      .select({ timezone: restaurantSettings.timezone })
      .from(restaurantSettings)
      .where(eq(restaurantSettings.id, 1));
    const timezone = setting?.timezone ?? "Asia/Kolkata";
    const where = and(
      input.action ? eq(auditLogs.action, input.action) : undefined,
      input.actorId ? eq(auditLogs.actorUserId, input.actorId) : undefined,
    );
    const [totals] = await tx
      .select({ total: count() })
      .from(auditLogs)
      .where(where);
    const actor = alias(profiles, "actor");
    const rows = await tx
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        actorUserId: auditLogs.actorUserId,
        actorName: actor.fullName,
        metadata: auditLogs.metadata,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(actor, eq(auditLogs.actorUserId, actor.id))
      .where(where)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);

    return {
      rows: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
      page: input.page,
      pageSize: input.pageSize,
      total: totals.total,
      timezone,
    };
  }, readOnlyTx);
}

export async function getOperationalBranding() {
  const [setting] = await getDb()
    .select({ restaurantName: restaurantSettings.restaurantName })
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  return setting?.restaurantName ?? null;
}
