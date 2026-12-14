"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form";
import { Plus, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  dietLabels,
  diets,
  formatPrice,
  formatPriceRange,
  itemInput,
  parseHundredths,
  type Category,
  type ItemDetails,
  type ItemInput,
  type MenuVariant,
  type PageOf,
} from "@/lib/menu/model";
import {
  MenuConfirm,
  MenuField,
  MenuSelect,
  MenuSheet,
  fieldA11y,
} from "./editor-ui";
import {
  menuKeys,
  menuRequest,
  messageFor,
  queryPath,
  useDebounced,
  useMenuMutation,
} from "./menu-client";

type DraftPortion = {
  variantId?: string;
  name: string;
  price: string;
  sortOrder: number;
  isAvailable: boolean;
};
type Draft = {
  name: string;
  code: string;
  categoryId: string;
  description: string;
  dietaryType: ItemInput["dietaryType"];
  pricingType: ItemInput["pricingType"];
  price: string;
  variants: DraftPortion[];
  taxRate: string;
  taxInclusive: "inherit" | "inclusive" | "exclusive";
  isAvailable: boolean;
  sortOrder: number;
};

function asDecimal(value: number | null) {
  if (value === null) return "";
  return (value / 100).toFixed(2);
}

function portionDraft(variant: MenuVariant): DraftPortion {
  return {
    variantId: variant.id,
    name: variant.name,
    price: asDecimal(variant.pricePaise),
    sortOrder: variant.sortOrder,
    isAvailable: variant.isAvailable,
  };
}

export function ItemEditor({
  id,
  mode,
  initialCategory,
  onClose,
}: {
  id?: string;
  mode: "create" | "edit" | "view";
  initialCategory?: Pick<Category, "id" | "name">;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: menuKeys.item(id ?? ""),
    queryFn: ({ signal }) =>
      menuRequest<ItemDetails>("/items/" + id, { signal }),
    enabled: Boolean(id),
  });

  if (id && !detail.data) {
    return (
      <MenuSheet
        title="Menu item"
        description="Item details, portions and tax settings."
        onClose={onClose}
      >
        {detail.isError ? (
          <div role="alert" className="grid gap-3">
            <p>{messageFor(detail.error)}</p>
            <Button variant="outline" onClick={() => void detail.refetch()}>
              Retry
            </Button>
          </div>
        ) : (
          <Skeleton className="h-56" aria-label="Loading menu item" />
        )}
      </MenuSheet>
    );
  }

  const item = detail.data;
  if (item && mode === "view")
    return <ItemPreview item={item} onClose={onClose} />;
  return (
    <ItemForm
      key={id ?? "new"}
      item={item}
      initialCategory={initialCategory}
      onClose={onClose}
    />
  );
}

function ItemPreview({
  item,
  onClose,
}: {
  item: ItemDetails;
  onClose: () => void;
}) {
  return (
    <MenuSheet
      title={item.name}
      description={item.code + " · " + item.categoryName}
      onClose={onClose}
    >
      <div className="grid gap-5">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">{dietLabels[item.dietaryType]}</Badge>
          <Badge variant="secondary">
            {item.archivedAt
              ? "Archived"
              : item.sellable
                ? "Available"
                : "Not sellable"}
          </Badge>
        </div>
        {item.description && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">
            {item.description}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-muted-foreground">Selling price</dt>
            <dd>{formatPriceRange(item.minPricePaise, item.maxPricePaise)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Display order</dt>
            <dd>{item.sortOrder}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tax rate</dt>
            <dd>
              {item.taxRateBps === null
                ? "Restaurant default"
                : asDecimal(item.taxRateBps) + "%"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tax in price</dt>
            <dd>
              {item.taxInclusive === null
                ? "Restaurant default"
                : item.taxInclusive
                  ? "Included"
                  : "Excluded"}
            </dd>
          </div>
        </dl>
        {item.variants.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-medium">Portions</h3>
            <ul className="divide-y rounded-lg border">
              {item.variants.map((variant) => (
                <li
                  key={variant.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span>
                    {variant.name}{" "}
                    <span className="text-muted-foreground">
                      {variant.archivedAt
                        ? "· Archived"
                        : variant.isAvailable
                          ? ""
                          : "· Unavailable"}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {formatPrice(variant.pricePaise)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </MenuSheet>
  );
}

function ItemForm({
  item,
  initialCategory,
  onClose,
}: {
  item?: ItemDetails;
  initialCategory?: Pick<Category, "id" | "name">;
  onClose: () => void;
}) {
  const save = useMenuMutation();
  const [pendingPricing, setPendingPricing] = useState<ItemInput | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  const search = useDebounced(categorySearch.trim());
  const categoryFilters = { search, pageSize: 40, archived: "active" as const };
  const categoryList = useQuery({
    queryKey: menuKeys.categories(categoryFilters),
    queryFn: ({ signal }) =>
      menuRequest<PageOf<Category>>(queryPath("/categories", categoryFilters), {
        signal,
      }),
  });
  const startCategory = item
    ? { id: item.categoryId, name: item.categoryName }
    : initialCategory;
  const [selectedCategory, setSelectedCategory] = useState(startCategory);
  const form = useForm<Draft>({
    defaultValues: {
      name: item?.name ?? "",
      code: item?.code ?? "",
      categoryId: startCategory?.id ?? "",
      description: item?.description ?? "",
      dietaryType: item?.dietaryType ?? "VEG",
      pricingType: item?.pricingType ?? "FIXED",
      price: asDecimal(item?.pricePaise ?? null),
      variants:
        item?.variants
          .filter((variant) => !variant.archivedAt)
          .map(portionDraft) ?? [],
      taxRate: asDecimal(item?.taxRateBps ?? null),
      taxInclusive:
        item?.taxInclusive == null
          ? "inherit"
          : item.taxInclusive
            ? "inclusive"
            : "exclusive",
      isAvailable: item?.isAvailable ?? true,
      sortOrder: item?.sortOrder ?? 0,
    },
  });
  const { errors, isDirty, isSubmitting } = form.formState;
  const { fields, append, remove } = useFieldArray({
    name: "variants",
    control: form.control,
  });
  const pricingType = useWatch({ control: form.control, name: "pricingType" });
  const selectedId = useWatch({ control: form.control, name: "categoryId" });
  const restored = useWatch({ control: form.control, name: "variants" });
  const archivedVariants =
    item?.variants.filter(
      (variant) =>
        variant.archivedAt &&
        !restored.some((row) => row.variantId === variant.id),
    ) ?? [];
  const categoryRegistration = form.register("categoryId");
  const pending = isSubmitting || save.isPending;
  const options = categoryList.data?.rows;
  const needsSelectedOption =
    selectedCategory &&
    !options?.some((option) => option.id === selectedCategory.id);

  async function persist(values: ItemInput, confirmPricingChange = false) {
    try {
      await save.mutateAsync({
        path: item ? "/items/" + item.id : "/items",
        method: item ? "PATCH" : "POST",
        body: {
          ...values,
          ...(item && { revision: item.updatedAt, confirmPricingChange }),
        },
      });
      toast.success(item ? "Menu item updated" : "Menu item added");
      onClose();
    } catch (error) {
      const msg = messageFor(error);
      form.setError("root", { message: msg });
      toast.error(msg, { id: "menu-item-error" });
    }
  }

  const submit = form.handleSubmit(async (draft) => {
    form.clearErrors();
    const { price, taxRate, taxInclusive, variants, ...fields } = draft;
    const base = draft.pricingType === "FIXED" ? parseHundredths(price) : null;
    const taxRateBps = taxRate.trim() ? parseHundredths(taxRate, 10_000) : null;

    if (draft.pricingType === "FIXED" && base === null) {
      form.setError("price", {
        message: "Enter a valid rupee amount with up to two decimals.",
      });
    }
    if (taxRate.trim() && taxRateBps === null) {
      form.setError("taxRate", {
        message:
          "Enter a percentage between 0 and 100 with up to two decimals.",
      });
    }

    const portions =
      draft.pricingType === "VARIANT"
        ? variants.map(({ variantId, price, ...variant }, index) => {
            const pricePaise = parseHundredths(price);
            if (pricePaise === null)
              form.setError(`variants.${index}.price`, {
                message: "Enter a valid rupee amount.",
              });
            return { ...variant, id: variantId, pricePaise };
          })
        : [];

    const result = itemInput.safeParse({
      ...fields,
      pricePaise: base,
      variants: portions,
      taxRateBps,
      taxInclusive:
        taxInclusive === "inherit" ? null : taxInclusive === "inclusive",
    });
    if (!result.success) {
      for (const issue of result.error.issues) {
        const [name, index, property] = issue.path;
        if (
          name === "pricePaise" ||
          name === "taxRateBps" ||
          (name === "variants" && property === "pricePaise")
        )
          continue;
        if (name === "variants" && typeof index !== "number") {
          form.setError("root", { message: issue.message });
        } else if (issue.path.length) {
          form.setError(issue.path.join(".") as FieldPath<Draft>, {
            message: issue.message,
          });
        }
      }
      toast.error(
        result.error.issues[0]?.message ?? "Check the menu item details.",
        { id: "menu-item-error" },
      );
      return;
    }
    if (taxRate.trim() && taxRateBps === null) {
      toast.error(
        "Enter a percentage between 0 and 100 with up to two decimals.",
        { id: "menu-item-error" },
      );
      return;
    }
    if (item && item.pricingType !== result.data.pricingType)
      setPendingPricing(result.data);
    else await persist(result.data);
  });

  return (
    <MenuSheet
      title={item ? "Edit menu item" : "Add menu item"}
      description="Set the category, selling price and availability."
      dirty={isDirty}
      pending={pending}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="grid gap-7">
        <FieldSet>
          <FieldLegend>Basic information</FieldLegend>
          <FieldGroup>
            <MenuField
              id="item-name"
              label="Item name"
              error={errors.name?.message}
            >
              <Input
                {...fieldA11y("item-name", errors.name?.message)}
                {...form.register("name")}
                maxLength={150}
              />
            </MenuField>
            <div className="grid gap-4 sm:grid-cols-2">
              <MenuField
                id="item-code"
                label="Item code (optional)"
                error={errors.code?.message}
              >
                <Input
                  placeholder={item ? item.code : "Generated if blank"}
                  {...fieldA11y("item-code", errors.code?.message)}
                  {...form.register("code")}
                  maxLength={40}
                />
              </MenuField>
              <MenuField
                id="item-diet"
                label="Dietary classification"
                error={errors.dietaryType?.message}
              >
                <MenuSelect
                  {...fieldA11y("item-diet", errors.dietaryType?.message)}
                  {...form.register("dietaryType")}
                >
                  {diets.map((diet) => (
                    <option key={diet} value={diet}>
                      {dietLabels[diet]}
                    </option>
                  ))}
                </MenuSelect>
              </MenuField>
            </div>
            <MenuField
              id="item-category"
              label="Category"
              error={errors.categoryId?.message}
            >
              <Input
                aria-label="Find a category"
                placeholder="Find a category"
                value={categorySearch}
                onChange={(event) => setCategorySearch(event.target.value)}
                maxLength={100}
              />
              <MenuSelect
                {...fieldA11y("item-category", errors.categoryId?.message)}
                {...categoryRegistration}
                value={selectedId}
                onChange={(event) => {
                  setSelectedCategory(
                    options?.find((option) => option.id === event.target.value),
                  );
                  void categoryRegistration.onChange(event);
                }}
              >
                <option value="">Select an active category</option>
                {needsSelectedOption && (
                  <option value={selectedCategory.id}>
                    {selectedCategory.name}
                    {item?.categoryArchived &&
                    item.categoryId === selectedCategory.id
                      ? " (archived)"
                      : ""}
                  </option>
                )}
                {options?.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </MenuSelect>
              {categoryList.isError ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void categoryList.refetch()}
                >
                  Retry loading categories
                </Button>
              ) : categoryList.isPending ? (
                <p role="status" className="text-sm text-muted-foreground">
                  Loading categories…
                </p>
              ) : categoryList.data &&
                categoryList.data.total > categoryFilters.pageSize ? (
                <p className="text-sm text-muted-foreground">
                  Search to narrow the category list.
                </p>
              ) : null}
            </MenuField>
            <MenuField
              id="item-description"
              label="Description (optional)"
              error={errors.description?.message}
            >
              <textarea
                className="min-h-20 rounded-md border border-input bg-card px-3 py-2 text-sm"
                {...fieldA11y("item-description", errors.description?.message)}
                {...form.register("description")}
                maxLength={1000}
              />
            </MenuField>
          </FieldGroup>
        </FieldSet>

        <FieldSet className="border-t pt-5">
          <FieldLegend>Pricing and variants</FieldLegend>
          <FieldGroup>
            <MenuField id="item-pricing" label="Pricing type">
              <MenuSelect id="item-pricing" {...form.register("pricingType")}>
                <option value="FIXED">Fixed price</option>
                <option value="VARIANT">Portion variants</option>
              </MenuSelect>
            </MenuField>
            {pricingType === "FIXED" ? (
              <MenuField
                id="item-price"
                label="Selling price (₹)"
                error={errors.price?.message}
              >
                <Input
                  inputMode="decimal"
                  placeholder="0.00"
                  {...fieldA11y("item-price", errors.price?.message)}
                  {...form.register("price")}
                />
              </MenuField>
            ) : (
              <div className="grid gap-3">
                {fields.map((variant, index) => {
                  const variantErrors = errors.variants?.[index];
                  return (
                    <fieldset
                      key={variant.id}
                      className="rounded-lg border p-3"
                    >
                      <legend className="px-1 text-sm font-medium">
                        Portion {index + 1}
                      </legend>
                      <div className="grid grid-cols-2 gap-3">
                        <MenuField
                          id={`variant-name-${index}`}
                          label="Portion name"
                          error={variantErrors?.name?.message}
                        >
                          <Input
                            {...fieldA11y(
                              `variant-name-${index}`,
                              variantErrors?.name?.message,
                            )}
                            {...form.register(`variants.${index}.name`)}
                            maxLength={100}
                          />
                        </MenuField>
                        <MenuField
                          id={`variant-price-${index}`}
                          label="Full price (₹)"
                          error={variantErrors?.price?.message}
                        >
                          <Input
                            inputMode="decimal"
                            {...fieldA11y(
                              `variant-price-${index}`,
                              variantErrors?.price?.message,
                            )}
                            {...form.register(`variants.${index}.price`)}
                          />
                        </MenuField>
                        <MenuField
                          id={`variant-order-${index}`}
                          label="Display order"
                          error={variantErrors?.sortOrder?.message}
                        >
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            {...fieldA11y(
                              `variant-order-${index}`,
                              variantErrors?.sortOrder?.message,
                            )}
                            {...form.register(`variants.${index}.sortOrder`, {
                              valueAsNumber: true,
                            })}
                          />
                        </MenuField>
                        <div className="flex flex-wrap items-end justify-between gap-1 pb-1">
                          <label className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              {...form.register(
                                `variants.${index}.isAvailable`,
                              )}
                            />{" "}
                            Available
                          </label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={
                              variant.variantId
                                ? `Archive portion ${index + 1}`
                                : `Remove portion ${index + 1}`
                            }
                            onClick={() => remove(index)}
                          >
                            <X aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </fieldset>
                  );
                })}
                <Button
                  type="button"
                  variant="outline"
                  className="justify-self-start"
                  disabled={fields.length >= 30}
                  onClick={() =>
                    append({
                      name: "",
                      price: "",
                      sortOrder: fields.length,
                      isAvailable: true,
                    })
                  }
                >
                  <Plus data-icon="inline-start" /> Add portion
                </Button>
                {archivedVariants.length > 0 && (
                  <details className="grid gap-2 text-sm">
                    <summary className="cursor-pointer font-medium">
                      Archived portions ({archivedVariants.length})
                    </summary>
                    <ul className="mt-2 grid gap-1">
                      {archivedVariants.map((variant) => (
                        <li
                          key={variant.id}
                          className="flex items-center justify-between gap-2"
                        >
                          <span>
                            {variant.name} · {formatPrice(variant.pricePaise)}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={fields.length >= 30}
                            onClick={() => append(portionDraft(variant))}
                          >
                            <RotateCcw data-icon="inline-start" /> Restore
                          </Button>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet className="border-t pt-5">
          <FieldLegend>Tax configuration</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <MenuField
              id="item-tax"
              label="Tax override (%)"
              error={errors.taxRate?.message}
            >
              <Input
                inputMode="decimal"
                placeholder="Restaurant default"
                {...fieldA11y("item-tax", errors.taxRate?.message)}
                {...form.register("taxRate")}
              />
            </MenuField>
            <MenuField id="item-inclusive" label="Tax in price">
              <MenuSelect
                id="item-inclusive"
                {...form.register("taxInclusive")}
              >
                <option value="inherit">Restaurant default</option>
                <option value="inclusive">Included</option>
                <option value="exclusive">Excluded</option>
              </MenuSelect>
            </MenuField>
          </FieldGroup>
        </FieldSet>

        <FieldSet className="border-t pt-5">
          <FieldLegend>Availability</FieldLegend>
          <FieldGroup className="grid gap-3 sm:grid-cols-2">
            <MenuField
              id="item-order"
              label="Display order"
              error={errors.sortOrder?.message}
            >
              <Input
                type="number"
                min={0}
                step={1}
                {...fieldA11y("item-order", errors.sortOrder?.message)}
                {...form.register("sortOrder", { valueAsNumber: true })}
              />
            </MenuField>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" {...form.register("isAvailable")} />{" "}
              Available for sale
            </label>
          </FieldGroup>
        </FieldSet>
        {errors.root?.message && (
          <p role="alert" className="text-sm text-destructive">
            {errors.root.message}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save menu item"}
          </Button>
        </div>
      </form>
      {pendingPricing && (
        <MenuConfirm
          title="Change pricing type?"
          description={
            pendingPricing.pricingType === "FIXED"
              ? "This will archive the existing portions and use the fixed selling price."
              : "This will replace the fixed price with the prices on individual portions."
          }
          action="Confirm price change"
          onClose={() => setPendingPricing(null)}
          onConfirm={() => {
            void persist(pendingPricing, true);
          }}
        />
      )}
    </MenuSheet>
  );
}
