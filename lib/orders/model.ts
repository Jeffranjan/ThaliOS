import { z } from "zod";
import type { orderItems, orders } from "@/db/schema";
import type {
  CatalogItem,
  CatalogVariant,
  MenuCatalog,
  PageOf,
} from "@/lib/menu/model";

export const orderTypes = ["DINE_IN", "TAKEAWAY", "DELIVERY"] as const;
export const orderStatuses = ["OPEN", "COMPLETED", "CANCELLED"] as const;
export const orderTypeLabels = {
  DINE_IN: "Dine-in",
  TAKEAWAY: "Takeaway",
  DELIVERY: "Delivery",
};
export const orderStatusLabels = {
  OPEN: "Open",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const maxQuantity = 999;
export const maxLines = 200;
export const maxPaise = 2_147_483_647;
export const orderId = z.uuid().transform((value) => value.toLowerCase());

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const phone = optionalText(40).refine(
  (value) =>
    value === null ||
    (/^\+?[\d ().-]+$/.test(value) &&
      value.replace(/\D/g, "").length >= 5 &&
      value.replace(/\D/g, "").length <= 20),
  "Enter a valid phone number.",
);

export const orderMetadata = z.strictObject({
  orderType: z.enum(orderTypes),
  customerName: optionalText(120),
  customerPhone: phone,
  notes: optionalText(1000),
});

const observed = z.strictObject({
  unitPricePaise: z.int().min(0).max(maxPaise),
  taxRateBps: z.int().min(0).max(10_000).nullable(),
  taxInclusive: z.boolean().nullable(),
});

const lineFields = {
  quantity: z.int().min(1).max(maxQuantity),
  notes: optionalText(500),
};
const newLine = z.strictObject({
  ...lineFields,
  menuItemId: orderId,
  variantId: orderId.nullable(),
  observed,
});
const savedLine = z.strictObject({
  ...lineFields,
  orderItemId: orderId,
  observed: observed.optional(),
});
const version = z.int().min(0).max(maxPaise);
export const createOrderInput = orderMetadata.extend({
  createKey: orderId,
  items: z.array(newLine).min(1).max(maxLines),
});
export const updateOrderInput = orderMetadata.extend({
  version,
  items: z
    .array(z.union([newLine, savedLine]))
    .min(1)
    .max(maxLines),
});
export const cancelOrderInput = z.strictObject({
  version,
  reason: z.string().trim().min(1).max(500),
});

const businessDate = z.iso.date().refine((value) => !value.startsWith("0000-"));
export const orderQuery = z
  .strictObject({
    search: z.string().trim().max(120).default(""),
    status: z.enum(orderStatuses).optional(),
    orderType: z.enum(orderTypes).optional(),
    startDate: businessDate.optional(),
    endDate: businessDate.optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(
    ({ startDate, endDate }) => !startDate || !endDate || startDate <= endDate,
  );

export type OrderType = (typeof orderTypes)[number];
export type OrderStatus = (typeof orderStatuses)[number];
export type OrderQuery = z.output<typeof orderQuery>;
export type OrderMetadata = z.output<typeof orderMetadata>;
export type CreateOrder = z.output<typeof createOrderInput>;
export type UpdateOrder = z.output<typeof updateOrderInput>;
export type CancelOrder = z.output<typeof cancelOrderInput>;
export type LineInput = UpdateOrder["items"][number];
export type PriceObservation = z.output<typeof observed>;
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderSnapshot = Pick<
  OrderItem,
  | "menuItemId"
  | "menuItemVariantId"
  | "categoryId"
  | "categoryName"
  | "itemName"
  | "itemCode"
  | "variantName"
  | "dietaryType"
> &
  PriceObservation;
export type OrderDetails = Omit<
  typeof orders.$inferSelect,
  "createKey" | "createHash" | "createResponse" | "billingAdjustments"
> & {
  creatorName: string | null;
  updaterName: string | null;
  cancellerName: string | null;
  timezone: string;
  items: OrderItem[];
};
export type OrderListRow = Pick<
  OrderDetails,
  | "id"
  | "orderNumber"
  | "orderType"
  | "status"
  | "version"
  | "customerName"
  | "subtotalPaise"
  | "createdAt"
  | "updatedAt"
  | "creatorName"
> & {
  itemCount: number;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceTotalPaise: number | null;
};
export type OrderList = PageOf<OrderListRow> & { timezone: string };
export type PriceChange = { index: number; current: OrderSnapshot };

export function catalogSnapshot(
  category: Pick<MenuCatalog["categories"][number], "id" | "name">,
  item: CatalogItem,
  variant: CatalogVariant | null,
): OrderSnapshot {
  const price =
    item.pricingType === "FIXED" ? item.pricePaise : variant?.pricePaise;
  if (price === undefined)
    throw new Error("A portion is required to price this item.");
  return {
    menuItemId: item.id,
    menuItemVariantId: variant?.id ?? null,
    categoryId: category.id,
    categoryName: category.name,
    itemName: item.name,
    itemCode: item.code,
    variantName: variant?.name ?? null,
    dietaryType: item.dietaryType,
    unitPricePaise: price,
    taxRateBps: item.tax.rateBps,
    taxInclusive: item.tax.inclusive,
  };
}

export function samePrice(a: PriceObservation, b: PriceObservation) {
  return (
    a.unitPricePaise === b.unitPricePaise &&
    a.taxRateBps === b.taxRateBps &&
    a.taxInclusive === b.taxInclusive
  );
}

export function sameSnapshot(a: OrderSnapshot, b: OrderSnapshot) {
  return (
    samePrice(a, b) &&
    a.menuItemId === b.menuItemId &&
    a.menuItemVariantId === b.menuItemVariantId &&
    a.categoryId === b.categoryId &&
    a.categoryName === b.categoryName &&
    a.itemName === b.itemName &&
    a.itemCode === b.itemCode &&
    a.variantName === b.variantName &&
    a.dietaryType === b.dietaryType
  );
}

export function merchandiseSubtotal(
  lines: ReadonlyArray<{ unitPricePaise: number; quantity: number }>,
) {
  return lines.reduce(
    (sum, line) => sum + line.unitPricePaise * line.quantity,
    0,
  );
}
