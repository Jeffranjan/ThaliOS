import "server-only";
import { createHash } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  or,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  auditLogs,
  invoices,
  orderItems,
  orders,
  profiles,
  restaurantSettings,
} from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { getCatalog } from "@/lib/menu/read";
import {
  catalogSnapshot,
  maxLines,
  maxPaise,
  merchandiseSubtotal,
  samePrice,
  sameSnapshot,
  type CancelOrder,
  type CreateOrder,
  type LineInput,
  type OrderDetails,
  type OrderItem,
  type OrderList,
  type OrderMetadata,
  type OrderQuery,
  type OrderSnapshot,
  type PriceChange,
  type UpdateOrder,
} from "./model";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type PlannedLine = OrderSnapshot & {
  id?: string;
  quantity: number;
  notes: string | null;
  lineSubtotalPaise: number;
};

const creator = alias(profiles, "creator");
const updater = alias(profiles, "updater");
const canceller = alias(profiles, "canceller");
const {
  createKey,
  createHash: hashColumn,
  createResponse,
  billingAdjustments,
  ...publicOrder
} = getTableColumns(orders);
const readSnapshot = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;

const isoTime = (value: string) => new Date(value).toISOString();

export async function readLines(tx: Tx, id: string) {
  return tx
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, id))
    .orderBy(asc(orderItems.sortOrder), asc(orderItems.id));
}

async function readOrder(tx: Tx, id: string): Promise<OrderDetails> {
  const [order] = await tx
    .select({
      ...publicOrder,
      creatorName: creator.fullName,
      updaterName: updater.fullName,
      cancellerName: canceller.fullName,
      timezone: sql<string>`coalesce(${restaurantSettings.timezone}, 'Asia/Kolkata')`,
    })
    .from(orders)
    .leftJoin(creator, eq(orders.createdBy, creator.id))
    .leftJoin(updater, eq(orders.updatedBy, updater.id))
    .leftJoin(canceller, eq(orders.cancelledBy, canceller.id))
    .leftJoin(restaurantSettings, eq(restaurantSettings.id, 1))
    .where(eq(orders.id, id));
  if (!order)
    throw new ApiError(404, "ORDER_NOT_FOUND", "This order was not found.");
  return {
    ...order,
    createdAt: isoTime(order.createdAt),
    updatedAt: isoTime(order.updatedAt),
    cancelledAt: order.cancelledAt && isoTime(order.cancelledAt),
    completedAt: order.completedAt && isoTime(order.completedAt),
    items: (await readLines(tx, id)).map((line) => ({
      ...line,
      createdAt: isoTime(line.createdAt),
      updatedAt: isoTime(line.updatedAt),
    })),
  };
}

export function getOrder(id: string) {
  return getDb().transaction((tx) => readOrder(tx, id), readSnapshot);
}

export function listOrders(input: OrderQuery): Promise<OrderList> {
  return getDb().transaction(async (tx) => {
    const [settings] = await tx
      .select({ timezone: restaurantSettings.timezone })
      .from(restaurantSettings)
      .where(eq(restaurantSettings.id, 1));
    const timezone = settings?.timezone ?? "Asia/Kolkata";
    const search = "%" + input.search.replace(/[\\%_]/g, "\\$&") + "%";
    const orderNumber = /^ORD-\d{6,}$/i.test(input.search)
      ? input.search.toUpperCase()
      : null;
    const matchSearch = orderNumber
      ? eq(orders.orderNumber, orderNumber)
      : or(
          ilike(orders.orderNumber, search),
          ilike(orders.customerName, search),
          ilike(orders.customerPhone, search),
          ilike(invoices.invoiceNumber, search),
        );
    const where = and(
      input.search ? matchSearch : undefined,
      input.status ? eq(orders.status, input.status) : undefined,
      input.orderType ? eq(orders.orderType, input.orderType) : undefined,
      input.startDate
        ? sql`${orders.createdAt} >= (${input.startDate}::date::timestamp at time zone ${timezone})`
        : undefined,
      input.endDate
        ? sql`${orders.createdAt} < ((${input.endDate}::date + 1)::timestamp at time zone ${timezone})`
        : undefined,
    );
    const [total] = await tx
      .select({ total: count() })
      .from(orders)
      .leftJoin(invoices, eq(invoices.orderId, orders.id))
      .where(where);
    const rows = await tx
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        orderType: orders.orderType,
        status: orders.status,
        version: orders.version,
        customerName: orders.customerName,
        subtotalPaise: orders.subtotalPaise,
        createdAt: orders.createdAt,
        updatedAt: orders.updatedAt,
        creatorName: creator.fullName,
        invoiceId: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        invoiceTotalPaise: invoices.grandTotalPaise,
        itemCount:
          sql<number>`(select coalesce(sum(quantity), 0) from public.order_items where order_id = ${orders.id})`.mapWith(
            Number,
          ),
      })
      .from(orders)
      .leftJoin(creator, eq(orders.createdBy, creator.id))
      .leftJoin(invoices, eq(invoices.orderId, orders.id))
      .where(where)
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize);
    return {
      rows: rows.map((row) => ({
        ...row,
        createdAt: isoTime(row.createdAt),
        updatedAt: isoTime(row.updatedAt),
      })),
      total: total.total,
      page: input.page,
      pageSize: input.pageSize,
      timezone,
    };
  }, readSnapshot);
}

function metadata(input: OrderMetadata) {
  return {
    orderType: input.orderType,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    notes: input.notes,
  };
}

function snapshot(source: OrderSnapshot): OrderSnapshot {
  const {
    menuItemId,
    menuItemVariantId,
    categoryId,
    categoryName,
    itemName,
    itemCode,
    variantName,
    dietaryType,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
  } = source;
  return {
    menuItemId,
    menuItemVariantId,
    categoryId,
    categoryName,
    itemName,
    itemCode,
    variantName,
    dietaryType,
    unitPricePaise,
    taxRateBps,
    taxInclusive,
  };
}

async function planLines(
  tx: Tx,
  inputs: LineInput[],
  previous: OrderItem[] = [],
) {
  const existing = new Map(previous.map((line) => [line.id, line]));
  const used = new Set<string>();
  const needed = new Set<string>();
  const selections = inputs.map((input) => {
    if ("menuItemId" in input) {
      needed.add(input.menuItemId);
      return {
        input,
        prior: null,
        additional: input.quantity,
        menuItemId: input.menuItemId,
        variantId: input.variantId,
      };
    }
    const prior = existing.get(input.orderItemId);
    if (!prior || used.has(input.orderItemId)) {
      throw new ApiError(
        400,
        "INVALID_ORDER_LINE",
        "Each saved line must belong to this order and appear only once.",
      );
    }
    used.add(input.orderItemId);
    const additional = Math.max(0, input.quantity - prior.quantity);
    if (additional) needed.add(prior.menuItemId);
    return {
      input,
      prior,
      additional,
      menuItemId: prior.menuItemId,
      variantId: prior.menuItemVariantId,
    };
  });

  const catalog = needed.size
    ? await getCatalog(tx, [...needed])
    : { categories: [] };
  const sellable = new Map(
    catalog.categories.flatMap((category) =>
      category.items.map((item) => [item.id, { category, item }] as const),
    ),
  );
  const changes: PriceChange[] = [];
  const planned: PlannedLine[] = [];
  function append(
    current: OrderSnapshot,
    quantity: number,
    notes: string | null,
    id?: string,
  ) {
    planned.push({
      ...snapshot(current),
      id,
      quantity,
      notes,
      lineSubtotalPaise: current.unitPricePaise * quantity,
    });
  }

  for (const [
    index,
    { input, prior, additional, menuItemId, variantId },
  ] of selections.entries()) {
    if (!additional && prior) {
      append(prior, input.quantity, input.notes, prior.id);
      continue;
    }
    const selection = sellable.get(menuItemId);
    if (!selection)
      throw new ApiError(
        409,
        "ITEM_UNAVAILABLE",
        "An item is no longer available to add. Refresh the menu.",
        { index },
      );
    const { category, item } = selection;
    const variant =
      item.variants.find((portion) => portion.id === variantId) ?? null;
    if (item.pricingType === "FIXED" ? variantId !== null : !variant) {
      throw new ApiError(
        409,
        "VARIANT_UNAVAILABLE",
        "The selected portion is no longer available for this item.",
        { index },
      );
    }
    const current = catalogSnapshot(category, item, variant);
    if (!input.observed || !samePrice(current, input.observed)) {
      changes.push({ index, current });
      continue;
    }
    if (prior && sameSnapshot(prior, current) && prior.notes === input.notes) {
      append(prior, input.quantity, input.notes, prior.id);
      continue;
    }
    if (prior) append(prior, prior.quantity, input.notes, prior.id);
    append(current, additional, input.notes);
  }

  if (changes.length)
    throw new ApiError(
      409,
      "PRICE_CHANGED",
      "Menu pricing or tax changed. Review the updated cart before saving.",
      changes,
    );
  const subtotalPaise = merchandiseSubtotal(planned);
  if (planned.length > maxLines || subtotalPaise > maxPaise) {
    throw new ApiError(
      400,
      "ORDER_LIMIT",
      "This order exceeds the supported line count or subtotal.",
    );
  }
  return { planned, subtotalPaise };
}

async function writeLines(
  tx: Tx,
  id: string,
  planned: PlannedLine[],
  previous: OrderItem[] = [],
) {
  const retained = new Set(planned.map((line) => line.id));
  const removed = previous
    .filter((line) => !retained.has(line.id))
    .map((line) => line.id);
  if (removed.length)
    await tx
      .delete(orderItems)
      .where(and(eq(orderItems.orderId, id), inArray(orderItems.id, removed)));
  const pending: (typeof orderItems.$inferInsert)[] = [];
  const priorById = new Map(previous.map((line) => [line.id, line]));
  for (const [sortOrder, { id: lineId, ...line }] of planned.entries()) {
    if (!lineId) {
      pending.push({ ...line, orderId: id, sortOrder });
      continue;
    }
    const prior = priorById.get(lineId)!;
    if (
      prior.quantity === line.quantity &&
      prior.notes === line.notes &&
      prior.sortOrder === sortOrder
    )
      continue;
    await tx
      .update(orderItems)
      .set({
        quantity: line.quantity,
        notes: line.notes,
        lineSubtotalPaise: line.lineSubtotalPaise,
        sortOrder,
        updatedAt: sql`now()`,
      })
      .where(and(eq(orderItems.orderId, id), eq(orderItems.id, lineId)));
  }
  if (pending.length) await tx.insert(orderItems).values(pending);
}

async function audit(
  tx: Tx,
  actor: string,
  action: string,
  order: OrderDetails,
  changes: Record<string, unknown>,
) {
  await tx.insert(auditLogs).values({
    actorUserId: actor,
    action,
    entityType: "order",
    entityId: order.id,
    metadata: {
      orderNumber: order.orderNumber,
      version: order.version,
      ...changes,
    },
  });
}

const auditLine = (line: OrderItem) => ({
  id: line.id,
  menuItemId: line.menuItemId,
  variantId: line.menuItemVariantId,
  quantity: line.quantity,
});

export function createOrder(actor: string, input: CreateOrder) {
  return getDb().transaction(async (tx) => {
    const hash = createHash("sha256")
      .update(JSON.stringify({ ...metadata(input), items: input.items }))
      .digest("hex");
    // A transaction lock serializes retries before any catalog checks. The unique key also protects the stored order.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${"order:" + actor + ":" + input.createKey}, 0))`,
    );
    const [previous] = await tx
      .select({ hash: hashColumn, response: createResponse })
      .from(orders)
      .where(and(eq(orders.createdBy, actor), eq(createKey, input.createKey)));
    if (previous) {
      if (previous.hash !== hash)
        throw new ApiError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This save key was already used for a different order.",
        );
      if (!previous.response)
        throw new Error("Created order has no idempotency result.");
      return previous.response as OrderDetails;
    }
    const { planned, subtotalPaise } = await planLines(tx, input.items);
    const [{ id }] = await tx
      .insert(orders)
      .values({
        ...metadata(input),
        createdBy: actor,
        updatedBy: actor,
        createKey: input.createKey,
        createHash: hash,
        subtotalPaise,
        orderNumber: sql`(select 'ORD-' || lpad(n, greatest(6, length(n)), '0')
        from (select nextval('public.order_number_seq')::text as n) as sequence_value)`,
      })
      .returning({ id: orders.id });
    await writeLines(tx, id, planned);
    const order = await readOrder(tx, id);
    await audit(tx, actor, "ORDER_CREATED", order, {
      subtotalPaise,
      items: order.items.map(auditLine),
    });
    await tx
      .update(orders)
      .set({ createResponse: order })
      .where(eq(orders.id, id));
    return order;
  });
}

export async function lockOpenOrder(
  tx: Tx,
  id: string,
  expectedVersion: number,
) {
  const [current] = await tx
    .select({ ...publicOrder, billingAdjustments })
    .from(orders)
    .where(eq(orders.id, id))
    .for("update");
  if (!current)
    throw new ApiError(404, "ORDER_NOT_FOUND", "This order was not found.");
  if (current.status !== "OPEN")
    throw new ApiError(409, "ORDER_CLOSED", "This order is no longer open.");
  if (current.version !== expectedVersion) {
    throw new ApiError(
      409,
      "VERSION_CONFLICT",
      "Someone else changed this order. Reload the latest saved version to continue.",
    );
  }
  return current;
}

export function updateOrder(actor: string, id: string, input: UpdateOrder) {
  return getDb().transaction(async (tx) => {
    const current = await lockOpenOrder(tx, id, input.version);
    const previous = await readLines(tx, id);
    const { planned, subtotalPaise } = await planLines(
      tx,
      input.items,
      previous,
    );
    const updates = metadata(input);
    const changedFields = (
      Object.keys(updates) as (keyof OrderMetadata)[]
    ).filter((key) => current[key] !== updates[key]);
    const sameLines =
      planned.length === previous.length &&
      planned.every((line, index) => {
        const prior = previous[index];
        return (
          line.id === prior.id &&
          line.quantity === prior.quantity &&
          line.notes === prior.notes
        );
      });
    if (!changedFields.length && sameLines) return readOrder(tx, id);

    await writeLines(tx, id, planned, previous);
    await tx
      .update(orders)
      .set({
        ...updates,
        subtotalPaise,
        updatedBy: actor,
        version: current.version + 1,
        updatedAt: sql`now()`,
      })
      .where(eq(orders.id, id));
    const order = await readOrder(tx, id);
    const priorById = new Map(previous.map((line) => [line.id, line]));
    const nextIds = new Set(order.items.map((line) => line.id));
    await audit(tx, actor, "ORDER_UPDATED", order, {
      changedFields,
      previousSubtotalPaise: current.subtotalPaise,
      subtotalPaise,
      added: order.items
        .filter((line) => !priorById.has(line.id))
        .map(auditLine),
      removed: previous.filter((line) => !nextIds.has(line.id)).map(auditLine),
      changed: order.items.flatMap((line) => {
        const prior = priorById.get(line.id);
        return prior &&
          (prior.quantity !== line.quantity || prior.notes !== line.notes)
          ? [
              {
                id: line.id,
                previousQuantity: prior.quantity,
                quantity: line.quantity,
                notesChanged: prior.notes !== line.notes,
              },
            ]
          : [];
      }),
    });
    return order;
  });
}

export function cancelOrder(actor: string, id: string, input: CancelOrder) {
  return getDb().transaction(async (tx) => {
    const current = await lockOpenOrder(tx, id, input.version);
    await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        cancellationReason: input.reason,
        cancelledBy: actor,
        cancelledAt: sql`now()`,
        updatedBy: actor,
        updatedAt: sql`now()`,
        version: current.version + 1,
      })
      .where(eq(orders.id, id));
    const order = await readOrder(tx, id);
    await audit(tx, actor, "ORDER_CANCELLED", order, {
      cancellationReason: input.reason,
      subtotalPaise: order.subtotalPaise,
    });
    return order;
  });
}
