import { z } from "zod";
import type { categories, menuItems, menuVariants } from "@/db/schema/menu";

export const diets = ["VEG", "NON_VEG", "EGG"] as const;
export const dietLabels = {
  VEG: "Veg",
  NON_VEG: "Non-veg",
  EGG: "Egg",
} as const;
export const archives = ["active", "archived", "all"] as const;
export const availabilityFilters = ["all", "available", "unavailable"] as const;
export const itemSorts = ["display", "name", "code", "updated"] as const;
const intLimit = 2_147_483_647;

export const idSchema = z.uuid();
const price = z.int().min(0).max(intLimit);
const sortOrder = z.int().min(0).max(intLimit);
const description = z
  .string()
  .trim()
  .max(1000)
  .nullable()
  .transform((value) => value || null);
const revision = z.string().min(1).max(64);

export const categoryInput = z.strictObject({
  name: z.string().trim().min(1, "Name is required.").max(100),
  description,
  sortOrder,
});
export const categoryEdit = categoryInput.extend({ revision });

const variantInput = z.strictObject({
  id: idSchema.optional(),
  name: z.string().trim().min(1, "Variant name is required.").max(100),
  pricePaise: price,
  isAvailable: z.boolean(),
  sortOrder,
});

export function normalizeCode(value: string) {
  return value.trim().toUpperCase();
}

const itemFields = {
  categoryId: idSchema,
  name: z.string().trim().min(1, "Name is required.").max(150),
  code: z
    .string()
    .transform(normalizeCode)
    .pipe(
      z
        .string()
        .regex(
          /^(?:[A-Z0-9][A-Z0-9_-]{0,39})?$/,
          "Use up to 40 letters, digits, hyphens or underscores.",
        ),
    )
    .default(""),
  description,
  dietaryType: z.enum(diets),
  pricingType: z.enum(["FIXED", "VARIANT"]),
  pricePaise: price.nullable(),
  variants: z.array(variantInput).max(30),
  taxRateBps: z.int().min(0).max(10_000).nullable(),
  taxInclusive: z.boolean().nullable(),
  isAvailable: z.boolean(),
  sortOrder,
};

function validatePricing(
  item: z.output<z.ZodObject<typeof itemFields>>,
  ctx: z.RefinementCtx,
) {
  if (item.pricingType === "FIXED") {
    if (item.pricePaise === null)
      ctx.addIssue({
        code: "custom",
        path: ["pricePaise"],
        message: "Enter a fixed selling price.",
      });
    if (item.variants.length)
      ctx.addIssue({
        code: "custom",
        path: ["variants"],
        message: "Fixed-price items cannot have active variants.",
      });
  } else {
    if (item.pricePaise !== null)
      ctx.addIssue({
        code: "custom",
        path: ["pricePaise"],
        message: "Set prices on individual variants.",
      });
    if (!item.variants.length)
      ctx.addIssue({
        code: "custom",
        path: ["variants"],
        message: "Add at least one portion variant.",
      });
  }
  const names = new Set<string>();
  const ids = new Set<string>();
  item.variants.forEach((variant, index) => {
    const name = variant.name.toLowerCase();
    if (names.has(name))
      ctx.addIssue({
        code: "custom",
        path: ["variants", index, "name"],
        message: "Use a different variant name.",
      });
    if (variant.id && ids.has(variant.id))
      ctx.addIssue({
        code: "custom",
        path: ["variants", index, "id"],
        message: "A variant can only be edited once.",
      });
    names.add(name);
    if (variant.id) ids.add(variant.id);
  });
}

export const itemInput = z
  .strictObject(itemFields)
  .superRefine(validatePricing);
export const itemEdit = z
  .strictObject({
    ...itemFields,
    revision,
    confirmPricingChange: z.boolean().optional(),
  })
  .superRefine(validatePricing);
export const archiveCategoryInput = z.strictObject({
  confirmActiveItems: z.boolean().optional(),
});
export const availabilityInput = z.strictObject({ isAvailable: z.boolean() });

const listParameters = {
  search: z.string().trim().max(100).default(""),
  archived: z.enum(archives).default("active"),
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
};

export const categoryQuery = z.strictObject({
  ...listParameters,
  sortBy: z.enum(["display", "name"]).default("display"),
});
export const itemQuery = z.strictObject({
  ...listParameters,
  categoryId: idSchema.optional(),
  dietaryType: z.enum(diets).optional(),
  availability: z.enum(availabilityFilters).default("all"),
  sortBy: z.enum(itemSorts).default("display"),
});

export type CategoryInput = z.output<typeof categoryInput>;
export type CategoryEdit = z.output<typeof categoryEdit>;
export type ItemInput = z.output<typeof itemInput>;
export type ItemEdit = z.output<typeof itemEdit>;
export type CategoryQuery = z.output<typeof categoryQuery>;
export type ItemQuery = z.output<typeof itemQuery>;
export type Category = typeof categories.$inferSelect & {
  activeItemCount: number;
};
export type MenuItem = typeof menuItems.$inferSelect;
export type MenuVariant = typeof menuVariants.$inferSelect;
export type ItemListRow = MenuItem & {
  categoryName: string;
  categoryArchived: boolean;
  sellable: boolean;
  taxCompatible: boolean;
  minPricePaise: number | null;
  maxPricePaise: number | null;
};
export type ItemDetails = ItemListRow & { variants: MenuVariant[] };
export type PageOf<T> = {
  rows: T[];
  page: number;
  pageSize: number;
  total: number;
};
export type TaxDefaults = { rateBps: number | null; inclusive: boolean | null };
export type CatalogVariant = Pick<
  MenuVariant,
  "id" | "name" | "pricePaise" | "sortOrder"
>;
type CatalogItemBase = Pick<
  MenuItem,
  "id" | "name" | "code" | "description" | "dietaryType" | "sortOrder"
> & { tax: TaxDefaults };
export type CatalogItem = CatalogItemBase &
  (
    | { pricingType: "FIXED"; pricePaise: number; variants: [] }
    | { pricingType: "VARIANT"; pricePaise: null; variants: CatalogVariant[] }
  );
export type MenuCatalog = {
  categories: (Pick<Category, "id" | "name" | "description" | "sortOrder"> & {
    items: CatalogItem[];
  })[];
};

export function effectiveTax(
  rateBps: number | null,
  inclusive: boolean | null,
  defaults: TaxDefaults,
): TaxDefaults {
  return {
    rateBps: rateBps ?? defaults.rateBps,
    inclusive: inclusive ?? defaults.inclusive,
  };
}

/** Parse an ungrouped INR or percent decimal into paise or basis points. */
export function parseHundredths(value: string, max = intLimit): number | null {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const result = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return result <= max ? result : null;
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});

export function formatPrice(paise: number) {
  return inr.format(paise / 100);
}

export function formatPriceRange(min: number | null, max: number | null) {
  if (min === null || max === null) return "—";
  return min === max
    ? formatPrice(min)
    : formatPrice(min) + "–" + formatPrice(max);
}
