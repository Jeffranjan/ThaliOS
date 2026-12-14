import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, getTableColumns, lt, sql } from "drizzle-orm";
import {
  auditLogs,
  invoiceCounters,
  invoices,
  orders,
  payments,
  restaurantSettings,
} from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { lockOpenOrder, readLines } from "@/lib/orders/service";
import { enabledPaymentMethods } from "@/lib/settings/service";
import {
  applyPayments,
  BillingError,
  calculateBill,
  invoiceNumber,
  invoiceYear,
} from "./calculate";
import {
  adjustmentsSchema,
  billPolicySchema,
  emptyAdjustments,
  invoiceSnapshotSchema,
  type Adjustments,
  type BillPolicy,
  type BillPreview,
  type InvoiceDetail,
  type PreviewInput,
  type RecordedPayment,
  type SaveAdjustmentsInput,
  type SettlementInput,
} from "./model";
import {
  defaultReceiptPreferences,
  type PrintFormat,
  type ReceiptPreferences,
} from "./print";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type LockedOrder = Awaited<ReturnType<typeof lockOpenOrder>>;
const { settlementKey, settlementHash, ...invoiceColumns } =
  getTableColumns(invoices);
type InvoiceRow = Pick<
  typeof invoices.$inferSelect,
  keyof typeof invoiceColumns
>;

const reader = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;
const digest = (input: object) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");

function enforce<T>(calculate: () => T): T {
  try {
    return calculate();
  } catch (error) {
    if (error instanceof BillingError) {
      const status = [
        "TAX_CONFIGURATION",
        "CHARGE_TAX_UNSET",
        "INVOICE_NUMBERS_EXHAUSTED",
      ].includes(error.code)
        ? 409
        : 400;
      throw new ApiError(status, error.code, error.message);
    }
    throw error;
  }
}

async function policyFor(tx: Tx, lock: boolean) {
  const query = tx
    .select()
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  const [setting] = lock ? await query.for("share") : await query;
  if (!setting?.billingTaxMode) {
    throw new ApiError(
      409,
      "BILLING_SETUP_REQUIRED",
      "Billing setup is required. Ask an Admin to configure invoice identity and GST treatment.",
    );
  }
  const normalized = billPolicySchema.safeParse({
    issuer: {
      name: setting.restaurantName,
      legalName: setting.legalBusinessName,
      address: setting.address,
      phone: setting.phone,
      email: setting.email,
      gstin: setting.gstin,
      currency: setting.currency,
      timezone: setting.timezone,
      invoicePrefix: setting.invoicePrefix,
      taxMode: setting.billingTaxMode,
    },
    rounding: {
      mode: setting.roundingMode,
      incrementPaise: setting.roundingIncrementPaise,
    },
    packagingTax:
      setting.packagingTaxRateBps === null
        ? null
        : {
            rateBps: setting.packagingTaxRateBps,
            inclusive: setting.packagingTaxInclusive,
          },
    deliveryTax:
      setting.deliveryTaxRateBps === null
        ? null
        : {
            rateBps: setting.deliveryTaxRateBps,
            inclusive: setting.deliveryTaxInclusive,
          },
  });
  if (!normalized.success) {
    throw new ApiError(
      409,
      "BILLING_SETUP_INVALID",
      "Billing settings are invalid. Ask an Admin to review invoice identity, taxes and rounding.",
    );
  }
  const enabledMethods = enabledPaymentMethods(setting);
  if (!enabledMethods.length) {
    throw new ApiError(
      409,
      "BILLING_SETUP_INVALID",
      "At least one payment method must be enabled in settings.",
    );
  }
  return { policy: normalized.data, enabledMethods };
}

function ensureOpen(
  status: LockedOrder["status"],
  version: number,
  expected: number,
) {
  if (status !== "OPEN")
    throw new ApiError(
      409,
      "ORDER_CLOSED",
      "This order is no longer open. Check Orders for its status and invoice.",
    );
  if (version !== expected)
    throw new ApiError(
      409,
      "VERSION_CONFLICT",
      "Someone else changed this order. Reload the latest order before billing.",
    );
}

async function buildQuote(
  tx: Tx,
  order: Pick<
    LockedOrder,
    "id" | "version" | "subtotalPaise" | "orderType" | "billingAdjustments"
  >,
  adjustments: Adjustments | undefined,
  lockSettings: boolean,
) {
  const { policy, enabledMethods } = await policyFor(tx, lockSettings);
  const normalized =
    adjustments ??
    adjustmentsSchema.parse(order.billingAdjustments ?? emptyAdjustments);
  const saved = await readLines(tx, order.id);
  const items = saved.map(
    ({
      id: orderItemId,
      menuItemId,
      menuItemVariantId,
      categoryId,
      categoryName,
      itemName,
      itemCode,
      variantName,
      quantity,
      unitPricePaise,
      taxRateBps,
      taxInclusive,
      notes,
    }) => ({
      orderItemId,
      menuItemId,
      menuItemVariantId,
      categoryId,
      categoryName,
      itemName,
      itemCode,
      variantName,
      quantity,
      unitPricePaise,
      taxRateBps,
      taxInclusive,
      notes,
    }),
  );
  const bill = enforce(() =>
    calculateBill(items, order.orderType, normalized, policy),
  );
  if (bill.totals.merchandiseSubtotalPaise !== order.subtotalPaise) {
    throw new ApiError(
      409,
      "ORDER_TOTAL_MISMATCH",
      "Saved order totals do not match its items. Reload the order before billing.",
    );
  }
  const fingerprint = digest({
    schemaVersion: 1,
    orderId: order.id,
    orderVersion: order.version,
    adjustments: normalized,
    policy,
    enabledMethods,
    bill,
  });
  const preview: BillPreview = {
    orderId: order.id,
    orderVersion: order.version,
    adjustments: normalized,
    fingerprint,
    bill,
    taxMode: policy.issuer.taxMode,
    packagingTax: policy.packagingTax,
    deliveryTax: policy.deliveryTax,
    enabledMethods,
  };
  return { preview, policy, enabledMethods };
}

export function previewBill(id: string, input: PreviewInput) {
  return getDb().transaction(async (tx) => {
    const [order] = await tx
      .select({
        id: orders.id,
        status: orders.status,
        version: orders.version,
        subtotalPaise: orders.subtotalPaise,
        orderType: orders.orderType,
        billingAdjustments: orders.billingAdjustments,
      })
      .from(orders)
      .where(eq(orders.id, id));
    if (!order)
      throw new ApiError(404, "ORDER_NOT_FOUND", "This order was not found.");
    ensureOpen(order.status, order.version, input.version);
    return (await buildQuote(tx, order, input.adjustments, false)).preview;
  }, reader);
}

async function billingAudits(
  tx: Tx,
  actorId: string,
  order: LockedOrder,
  preview: BillPreview,
) {
  const before = adjustmentsSchema.parse(
    order.billingAdjustments ?? emptyAdjustments,
  );
  const after = preview.adjustments;
  const entries: (typeof auditLogs.$inferInsert)[] = [];
  const fields = {
    actorUserId: actorId,
    entityType: "order",
    entityId: order.id,
  };
  const orderNumber = order.orderNumber;
  if (digest(before.discount) !== digest(after.discount)) {
    entries.push({
      ...fields,
      action: "ORDER_DISCOUNT_UPDATED",
      metadata: {
        orderNumber,
        before: before.discount,
        after: after.discount,
        appliedDiscountPaise: preview.bill.totals.discountPaise,
      },
    });
  }
  if (
    before.packagingPaise !== after.packagingPaise ||
    before.deliveryPaise !== after.deliveryPaise
  ) {
    entries.push({
      ...fields,
      action: "ORDER_CHARGES_UPDATED",
      metadata: {
        orderNumber,
        before: {
          packagingPaise: before.packagingPaise,
          deliveryPaise: before.deliveryPaise,
        },
        after: {
          packagingPaise: after.packagingPaise,
          deliveryPaise: after.deliveryPaise,
        },
      },
    });
  }
  if (entries.length) await tx.insert(auditLogs).values(entries);
}

export function saveBillingAdjustments(
  actorId: string,
  id: string,
  input: SaveAdjustmentsInput,
) {
  return getDb().transaction(async (tx) => {
    const order = await lockOpenOrder(tx, id, input.version);
    const { preview } = await buildQuote(tx, order, input.adjustments, true);
    const before = adjustmentsSchema.parse(
      order.billingAdjustments ?? emptyAdjustments,
    );
    if (digest(before) === digest(preview.adjustments))
      return { version: order.version, adjustments: before };
    await tx
      .update(orders)
      .set({
        billingAdjustments: preview.adjustments,
        version: order.version + 1,
        updatedBy: actorId,
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, id));
    await billingAudits(tx, actorId, order, preview);
    return { version: order.version + 1, adjustments: preview.adjustments };
  });
}

async function listPayments(
  tx: Tx,
  invoiceId: string,
): Promise<RecordedPayment[]> {
  const rows = await tx
    .select()
    .from(payments)
    .where(eq(payments.invoiceId, invoiceId))
    .orderBy(asc(payments.position));
  return rows.map(
    ({
      id,
      method,
      amountPaise,
      reference,
      cashTenderedPaise,
      changePaise,
      recordedBy,
      recordedAt,
    }) => ({
      id,
      method,
      amountPaise,
      reference,
      cashTenderedPaise,
      changePaise,
      recordedBy,
      recordedAt: recordedAt.toISOString(),
    }),
  );
}

async function invoiceResult(tx: Tx, row: InvoiceRow): Promise<InvoiceDetail> {
  const {
    id,
    orderId,
    invoiceNumber,
    issuedAt,
    createdBy,
    grandTotalPaise,
    snapshot,
  } = row;
  return {
    id,
    orderId,
    invoiceNumber,
    issuedAt: issuedAt.toISOString(),
    createdBy,
    grandTotalPaise,
    snapshot: invoiceSnapshotSchema.parse(snapshot),
    payments: await listPayments(tx, id),
  };
}

async function findInvoice(tx: Tx, column: "id" | "orderId", id: string) {
  const [invoice] = await tx
    .select(invoiceColumns)
    .from(invoices)
    .where(eq(invoices[column], id));
  return invoice;
}

export function getInvoice(id: string, column: "id" | "orderId") {
  return getDb().transaction(async (tx) => {
    const invoice = await findInvoice(tx, column, id);
    if (!invoice)
      throw new ApiError(
        404,
        "INVOICE_NOT_FOUND",
        "This invoice was not found.",
      );
    return invoiceResult(tx, invoice);
  }, reader);
}

export async function getReceiptPreferences(): Promise<ReceiptPreferences> {
  const [setting] = await getDb()
    .select({
      receiptDefaultFormat: restaurantSettings.receiptDefaultFormat,
      receiptPaperMm: restaurantSettings.receiptPaperMm,
      receiptHeader: restaurantSettings.receiptHeader,
      receiptFooter: restaurantSettings.receiptFooter,
    })
    .from(restaurantSettings)
    .where(eq(restaurantSettings.id, 1));
  if (!setting) return defaultReceiptPreferences;
  const defaultFormat: PrintFormat =
    setting.receiptDefaultFormat === "58mm" ||
    setting.receiptDefaultFormat === "80mm" ||
    setting.receiptDefaultFormat === "a4"
      ? setting.receiptDefaultFormat
      : setting.receiptPaperMm === 58
        ? "58mm"
        : "80mm";
  return {
    defaultFormat,
    receiptHeader: setting.receiptHeader?.trim() || null,
    receiptFooter: setting.receiptFooter?.trim() || null,
  };
}

export function getOrderPayments(id: string) {
  return getDb().transaction(async (tx) => {
    const [order] = await tx
      .select({ id: orders.id })
      .from(orders)
      .where(eq(orders.id, id));
    if (!order)
      throw new ApiError(404, "ORDER_NOT_FOUND", "This order was not found.");
    const invoice = await findInvoice(tx, "orderId", id);
    return invoice ? listPayments(tx, invoice.id) : [];
  }, reader);
}

async function allocateInvoiceNumber(
  tx: Tx,
  policy: BillPolicy,
  issuedAt: Date,
) {
  const year = invoiceYear(issuedAt, policy.issuer.timezone);
  const [counter] = await tx
    .insert(invoiceCounters)
    .values({ financialYear: year, lastValue: 1 })
    .onConflictDoUpdate({
      target: invoiceCounters.financialYear,
      set: { lastValue: sql`${invoiceCounters.lastValue} + 1` },
      setWhere: lt(invoiceCounters.lastValue, 999_999),
    })
    .returning({ next: invoiceCounters.lastValue });
  return enforce(() =>
    invoiceNumber(policy.issuer.invoicePrefix, year, counter?.next ?? 0),
  );
}

export function settleOrder(
  actor: { id: string; fullName: string },
  id: string,
  input: SettlementInput,
) {
  return getDb().transaction(async (tx) => {
    // Identical retries serialize before reading the result. Different keys still contend on the order row.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"settle:" + actor.id + ":" + input.settlementKey}, 0))`,
    );
    const hash = digest({
      id,
      version: input.version,
      adjustments: input.adjustments,
      fingerprint: input.fingerprint,
      payments: input.payments,
    });
    const [prior] = await tx
      .select({ ...invoiceColumns, hash: settlementHash })
      .from(invoices)
      .where(
        and(
          eq(invoices.createdBy, actor.id),
          eq(settlementKey, input.settlementKey),
        ),
      );
    if (prior) {
      if (prior.hash !== hash)
        throw new ApiError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This settlement key was already used for a different request.",
        );
      return invoiceResult(tx, prior);
    }

    const order = await lockOpenOrder(tx, id, input.version);
    const { policy, preview, enabledMethods } = await buildQuote(
      tx,
      order,
      input.adjustments,
      true,
    );
    if (preview.fingerprint !== input.fingerprint) {
      throw new ApiError(
        409,
        "PREVIEW_STALE",
        "The bill or billing settings changed. Review a fresh preview before completing payment.",
      );
    }
    const allowed = new Set(enabledMethods);
    if (input.payments.some((payment) => !allowed.has(payment.method))) {
      throw new ApiError(
        409,
        "PAYMENT_METHOD_DISABLED",
        "A selected payment method is disabled in restaurant settings. Review available payment methods before settling.",
      );
    }
    const grandTotalPaise = preview.bill.totals.grandTotalPaise;
    const allocations = enforce(() =>
      applyPayments(grandTotalPaise, input.payments),
    );
    const issuedAt = new Date();
    const number = await allocateInvoiceNumber(tx, policy, issuedAt);
    const snapshot = invoiceSnapshotSchema.parse({
      schemaVersion: 1,
      issuer: policy.issuer,
      customer: { name: order.customerName, phone: order.customerPhone },
      order: { number: order.orderNumber, type: order.orderType },
      settledByName: actor.fullName,
      adjustments: preview.adjustments,
      bill: preview.bill,
    });
    const [invoice] = await tx
      .insert(invoices)
      .values({
        orderId: id,
        invoiceNumber: number,
        issuedAt,
        createdBy: actor.id,
        snapshot,
        grandTotalPaise,
        settlementKey: input.settlementKey,
        settlementHash: hash,
      })
      .returning(invoiceColumns);
    if (allocations.length) {
      await tx.insert(payments).values(
        allocations.map((payment, position) => ({
          ...payment,
          position,
          invoiceId: invoice.id,
          recordedBy: actor.id,
          recordedAt: issuedAt,
        })),
      );
    }
    await tx
      .update(orders)
      .set({
        status: "COMPLETED",
        version: order.version + 1,
        billingAdjustments: preview.adjustments,
        updatedBy: actor.id,
        completedAt: issuedAt.toISOString(),
        updatedAt: issuedAt.toISOString(),
      })
      .where(eq(orders.id, id));

    const result = await invoiceResult(tx, invoice);
    const identifiers = {
      orderId: id,
      orderNumber: order.orderNumber,
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
    };
    await billingAudits(tx, actor.id, order, preview);
    await tx.insert(auditLogs).values([
      {
        actorUserId: actor.id,
        action: "ORDER_SETTLED",
        entityType: "order",
        entityId: id,
        metadata: {
          ...identifiers,
          grandTotalPaise,
          paymentIds: result.payments.map(({ id }) => id),
        },
      },
      {
        actorUserId: actor.id,
        action: "INVOICE_CREATED",
        entityType: "invoice",
        entityId: invoice.id,
        metadata: {
          ...identifiers,
          grandTotalPaise,
          taxPaise: snapshot.bill.totals.taxPaise,
        },
      },
      ...result.payments.map((payment) => ({
        actorUserId: actor.id,
        action: "PAYMENT_RECORDED",
        entityType: "payment",
        entityId: payment.id,
        metadata: {
          ...identifiers,
          method: payment.method,
          amountPaise: payment.amountPaise,
          cashTenderedPaise: payment.cashTenderedPaise,
          changePaise: payment.changePaise,
        },
      })),
    ]);
    return result;
  });
}
