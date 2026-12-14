import "server-only";
import { randomUUID } from "node:crypto";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { auditLogs, categories, menuItems, menuVariants } from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import type {
  CategoryEdit,
  CategoryInput,
  ItemEdit,
  ItemInput,
  MenuItem,
  MenuVariant,
} from "./model";

type Transaction = Parameters<
  Parameters<ReturnType<typeof getDb>["transaction"]>[0]
>[0];
type Entity = "category" | "menu_item";
type Change = { before: unknown; after: unknown };

async function audit(
  tx: Transaction,
  actorUserId: string,
  entityType: Entity,
  entityId: string,
  action: string,
  metadata: Record<string, unknown>,
) {
  await tx
    .insert(auditLogs)
    .values({ actorUserId, entityType, entityId, action, metadata });
}

function changes<T extends object>(before: T, after: Partial<T>) {
  const entries: Record<string, Change> = {};
  for (const key of Object.keys(after) as (keyof T & string)[]) {
    if (after[key] !== before[key])
      entries[key] = { before: before[key], after: after[key] };
  }
  return entries;
}

async function mutate<T>(run: (tx: Transaction) => Promise<T>) {
  try {
    return await getDb().transaction(run);
  } catch (error) {
    const cause = error instanceof Error && error.cause ? error.cause : error;
    if (
      cause &&
      typeof cause === "object" &&
      "code" in cause &&
      cause.code === "23505"
    ) {
      const constraint =
        "constraint_name" in cause ? cause.constraint_name : undefined;
      if (constraint === "categories_active_name_idx")
        throw new ApiError(
          409,
          "CATEGORY_NAME_TAKEN",
          "An active category already uses this name.",
        );
      if (constraint === "menu_items_code_key")
        throw new ApiError(
          409,
          "ITEM_CODE_TAKEN",
          "This menu item code is already in use.",
        );
      if (constraint === "menu_variants_active_name_idx")
        throw new ApiError(
          409,
          "VARIANT_NAME_TAKEN",
          "Two active variants cannot share a name.",
        );
    }
    throw error;
  }
}

async function lockCategory(tx: Transaction, id: string) {
  const [row] = await tx
    .select()
    .from(categories)
    .where(eq(categories.id, id))
    .for("update");
  if (!row)
    throw new ApiError(404, "CATEGORY_NOT_FOUND", "Category was not found.");
  return row;
}

async function lockActiveCategory(tx: Transaction, id: string) {
  const category = await lockCategory(tx, id);
  if (category.archivedAt)
    throw new ApiError(409, "CATEGORY_ARCHIVED", "Choose an active category.");
}

async function lockItem(tx: Transaction, id: string) {
  const [item] = await tx
    .select()
    .from(menuItems)
    .where(eq(menuItems.id, id))
    .for("update");
  if (!item)
    throw new ApiError(404, "ITEM_NOT_FOUND", "Menu item was not found.");
  return item;
}

function checkRevision(actual: string, expected: string) {
  if (actual !== expected)
    throw new ApiError(
      409,
      "MENU_CHANGED",
      "This record changed. Close and reopen it to edit the latest version.",
    );
}

export function createCategory(actor: string, values: CategoryInput) {
  return mutate(async (tx) => {
    const [row] = await tx
      .insert(categories)
      .values(values)
      .returning({ id: categories.id });
    await audit(tx, actor, "category", row.id, "CATEGORY_CREATED", values);
    return row;
  });
}

export function updateCategory(
  actor: string,
  id: string,
  { revision, ...values }: CategoryEdit,
) {
  return mutate(async (tx) => {
    const old = await lockCategory(tx, id);
    checkRevision(old.updatedAt, revision);
    const delta = changes(old, values);
    if (Object.keys(delta).length) {
      await tx.update(categories).set(values).where(eq(categories.id, id));
      await audit(tx, actor, "category", id, "CATEGORY_UPDATED", {
        changes: delta,
      });
    }
    return { id };
  });
}

export function setCategoryArchived(
  actor: string,
  id: string,
  archived: boolean,
  confirmed = false,
) {
  return mutate(async (tx) => {
    const old = await lockCategory(tx, id);
    if (Boolean(old.archivedAt) === archived) return { id };
    const [result] = await tx
      .select({ active: count() })
      .from(menuItems)
      .where(and(eq(menuItems.categoryId, id), isNull(menuItems.archivedAt)));
    if (archived && result.active > 0 && !confirmed) {
      throw new ApiError(
        409,
        "CATEGORY_CONFIRM_REQUIRED",
        "This category contains active items. Confirm to archive the category.",
      );
    }
    await tx
      .update(categories)
      .set({ archivedAt: archived ? sql`now()` : null })
      .where(eq(categories.id, id));
    await audit(
      tx,
      actor,
      "category",
      id,
      archived ? "CATEGORY_ARCHIVED" : "CATEGORY_RESTORED",
      { activeItemCount: result.active },
    );
    return { id };
  });
}

function itemValues(input: ItemInput, code: string) {
  const {
    categoryId,
    name,
    description,
    dietaryType,
    pricePaise,
    pricingType,
    taxRateBps,
    taxInclusive,
    isAvailable,
    sortOrder,
  } = input;
  return {
    categoryId,
    name,
    code,
    description,
    dietaryType,
    pricePaise,
    pricingType,
    taxRateBps,
    taxInclusive,
    isAvailable,
    sortOrder,
  };
}

function portionValues(
  menuItemId: string,
  { name, pricePaise, isAvailable, sortOrder }: ItemInput["variants"][number],
) {
  return { menuItemId, name, pricePaise, isAvailable, sortOrder };
}

function generateCode() {
  return "M-" + randomUUID().replaceAll("-", "").toUpperCase();
}

function pricingSnapshot(
  item: Pick<MenuItem, "pricingType" | "pricePaise">,
  variants: Pick<MenuVariant, "id" | "name" | "pricePaise">[],
) {
  return {
    pricingType: item.pricingType,
    pricePaise: item.pricePaise,
    variants: variants
      .map(({ id, name, pricePaise }) => ({ id, name, pricePaise }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  };
}

export function createItem(actor: string, input: ItemInput) {
  return mutate(async (tx) => {
    await lockActiveCategory(tx, input.categoryId);
    if (input.variants.some((variant) => variant.id))
      throw new ApiError(
        400,
        "INVALID_VARIANT",
        "New variants cannot include an existing ID.",
      );
    let row: { id: string; code: string } | undefined;
    if (input.code) {
      [row] = await tx
        .insert(menuItems)
        .values(itemValues(input, input.code))
        .returning({ id: menuItems.id, code: menuItems.code });
    } else {
      for (let attempt = 0; attempt < 3 && !row; attempt++) {
        [row] = await tx
          .insert(menuItems)
          .values(itemValues(input, generateCode()))
          .onConflictDoNothing({ target: menuItems.code })
          .returning({ id: menuItems.id, code: menuItems.code });
      }
    }
    if (!row)
      throw new ApiError(
        409,
        "CODE_GENERATION_FAILED",
        "Try creating the item again or enter a code.",
      );
    const portions = input.variants.length
      ? await tx
          .insert(menuVariants)
          .values(
            input.variants.map((variant) => portionValues(row.id, variant)),
          )
          .returning()
      : [];
    await audit(tx, actor, "menu_item", row.id, "MENU_ITEM_CREATED", {
      code: row.code,
      categoryId: input.categoryId,
      pricing: pricingSnapshot(input, portions),
    });
    return row;
  });
}

async function updatePortions(
  tx: Transaction,
  itemId: string,
  previous: MenuVariant[],
  desired: ItemInput["variants"],
) {
  const existing = new Map(previous.map((row) => [row.id, row]));
  const requested = new Map(
    desired.flatMap((variant) =>
      variant.id ? [[variant.id, variant] as const] : [],
    ),
  );
  for (const id of requested.keys()) {
    if (!existing.has(id))
      throw new ApiError(
        400,
        "INVALID_VARIANT",
        "A portion variant does not belong to this item.",
      );
  }

  // Free active names before a rename or a name swap. Retained IDs are reactivated below.
  const release = previous.filter(
    (row) =>
      !row.archivedAt &&
      (!requested.has(row.id) ||
        requested.get(row.id)?.name.toLowerCase() !== row.name.toLowerCase()),
  );
  const released = new Set(release.map((row) => row.id));
  if (release.length) {
    await tx
      .update(menuVariants)
      .set({ archivedAt: sql`now()` })
      .where(inArray(menuVariants.id, [...released]));
  }

  const next: MenuVariant[] = [];
  for (const variant of desired) {
    const values = portionValues(itemId, variant);
    const old = variant.id ? existing.get(variant.id) : undefined;
    if (!old) {
      const [created] = await tx
        .insert(menuVariants)
        .values(values)
        .returning();
      next.push(created);
    } else if (
      old.archivedAt ||
      released.has(old.id) ||
      Object.keys(changes(old, values)).length
    ) {
      const [updated] = await tx
        .update(menuVariants)
        .set({ ...values, archivedAt: null })
        .where(eq(menuVariants.id, old.id))
        .returning();
      next.push(updated);
    } else {
      next.push(old);
    }
  }
  return next;
}

export function updateItem(actor: string, id: string, input: ItemEdit) {
  return mutate(async (tx) => {
    const old = await lockItem(tx, id);
    checkRevision(old.updatedAt, input.revision);
    if (old.archivedAt)
      throw new ApiError(
        409,
        "ITEM_ARCHIVED",
        "Restore the item before editing it.",
      );
    if (old.pricingType !== input.pricingType && !input.confirmPricingChange) {
      throw new ApiError(
        409,
        "PRICING_CONFIRM_REQUIRED",
        "Confirm the change to this item's pricing type.",
      );
    }
    await lockActiveCategory(tx, input.categoryId);
    const previous = await tx
      .select()
      .from(menuVariants)
      .where(eq(menuVariants.menuItemId, id));
    const next = await updatePortions(tx, id, previous, input.variants);
    const base = itemValues(input, input.code || old.code);
    const delta = changes(old, base);
    const active = previous.filter((row) => !row.archivedAt);
    const priorVariants = new Map(active.map((row) => [row.id, row]));
    const variantChanges = next.flatMap<{
      id: string;
      change: Record<string, unknown>;
    }>((row) => {
      const oldVariant = priorVariants.get(row.id);
      if (!oldVariant)
        return [{ id: row.id, change: { after: portionValues(id, row) } }];
      const change = changes(oldVariant, portionValues(id, row));
      return Object.keys(change).length ? [{ id: row.id, change }] : [];
    });
    const nextIds = new Set(next.map((row) => row.id));
    const archivedVariantIds = active
      .filter((row) => !nextIds.has(row.id))
      .map((row) => row.id);

    if (
      Object.keys(delta).length ||
      variantChanges.length ||
      archivedVariantIds.length
    ) {
      await tx.update(menuItems).set(base).where(eq(menuItems.id, id));
      await audit(tx, actor, "menu_item", id, "MENU_ITEM_UPDATED", {
        changes: delta,
        variantChanges,
        archivedVariantIds,
      });
    }
    if (old.isAvailable !== input.isAvailable) {
      await audit(
        tx,
        actor,
        "menu_item",
        id,
        "MENU_ITEM_AVAILABILITY_CHANGED",
        { before: old.isAvailable, after: input.isAvailable },
      );
    }
    const before = pricingSnapshot(old, active);
    const after = pricingSnapshot(input, next);
    const priceChanged =
      before.pricingType !== after.pricingType ||
      before.pricePaise !== after.pricePaise ||
      before.variants.length !== after.variants.length ||
      before.variants.some((variant, index) => {
        const nextVariant = after.variants[index];
        return (
          variant.id !== nextVariant.id ||
          variant.pricePaise !== nextVariant.pricePaise
        );
      });
    if (priceChanged) {
      await audit(tx, actor, "menu_item", id, "MENU_ITEM_PRICE_CHANGED", {
        before,
        after,
      });
    }
    return { id };
  });
}

export function setItemAvailability(
  actor: string,
  id: string,
  isAvailable: boolean,
) {
  return mutate(async (tx) => {
    const old = await lockItem(tx, id);
    if (old.archivedAt)
      throw new ApiError(
        409,
        "ITEM_ARCHIVED",
        "Restore the item before changing availability.",
      );
    if (old.isAvailable !== isAvailable) {
      await tx
        .update(menuItems)
        .set({ isAvailable })
        .where(eq(menuItems.id, id));
      await audit(
        tx,
        actor,
        "menu_item",
        id,
        "MENU_ITEM_AVAILABILITY_CHANGED",
        { before: old.isAvailable, after: isAvailable },
      );
    }
    return { id };
  });
}

export function setItemArchived(actor: string, id: string, archived: boolean) {
  return mutate(async (tx) => {
    const old = await lockItem(tx, id);
    if (Boolean(old.archivedAt) === archived) return { id };
    if (!archived) await lockActiveCategory(tx, old.categoryId);
    await tx
      .update(menuItems)
      .set({ archivedAt: archived ? sql`now()` : null })
      .where(eq(menuItems.id, id));
    await audit(
      tx,
      actor,
      "menu_item",
      id,
      archived ? "MENU_ITEM_ARCHIVED" : "MENU_ITEM_RESTORED",
      { categoryId: old.categoryId },
    );
    return { id };
  });
}
