"use client";

import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { categoryInput, type Category } from "@/lib/menu/model";
import { MenuField, MenuSheet, fieldA11y } from "./editor-ui";
import {
  menuKeys,
  menuRequest,
  messageFor,
  useMenuMutation,
} from "./menu-client";

export function CategoryEditor({
  id,
  onClose,
}: {
  id?: string;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: menuKeys.category(id ?? ""),
    queryFn: ({ signal }) =>
      menuRequest<Category>("/categories/" + id, { signal }),
    enabled: Boolean(id),
  });

  if (id && !detail.data) {
    return (
      <MenuSheet
        title="Edit category"
        description="Update this category and its display order."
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
          <Skeleton className="h-44" aria-label="Loading category" />
        )}
      </MenuSheet>
    );
  }
  return (
    <CategoryForm key={id ?? "new"} category={detail.data} onClose={onClose} />
  );
}

function CategoryForm({
  category,
  onClose,
}: {
  category?: Category;
  onClose: () => void;
}) {
  const save = useMenuMutation();
  const form = useForm({
    defaultValues: {
      name: category?.name ?? "",
      description: category?.description ?? "",
      sortOrder: category?.sortOrder ?? 0,
    },
  });
  const { errors, isDirty, isSubmitting } = form.formState;
  const submit = form.handleSubmit(async (draft) => {
    form.clearErrors();
    const result = categoryInput.safeParse(draft);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const field = issue.path[0];
        if (
          field === "name" ||
          field === "description" ||
          field === "sortOrder"
        )
          form.setError(field, { message: issue.message });
      }
      toast.error(
        result.error.issues[0]?.message ?? "Check the category fields.",
        { id: "menu-category-error" },
      );
      return;
    }
    try {
      await save.mutateAsync({
        path: category ? "/categories/" + category.id : "/categories",
        method: category ? "PATCH" : "POST",
        body: {
          ...result.data,
          ...(category && { revision: category.updatedAt }),
        },
      });
      toast.success(category ? "Category updated" : "Category added");
      onClose();
    } catch (error) {
      const msg = messageFor(error);
      form.setError("root", { message: msg });
      toast.error(msg, { id: "menu-category-error" });
    }
  });

  return (
    <MenuSheet
      title={category ? "Edit category" : "Add category"}
      description="Categories group menu items and control their display order."
      dirty={isDirty}
      pending={isSubmitting}
      onClose={onClose}
    >
      <form onSubmit={submit} noValidate className="grid gap-6">
        <FieldGroup>
          <MenuField
            id="category-name"
            label="Category name"
            error={errors.name?.message}
          >
            <Input
              {...fieldA11y("category-name", errors.name?.message)}
              {...form.register("name")}
              maxLength={100}
            />
          </MenuField>
          <MenuField
            id="category-description"
            label="Description (optional)"
            error={errors.description?.message}
          >
            <textarea
              className="min-h-24 rounded-md border border-input bg-card px-3 py-2 text-sm"
              {...fieldA11y(
                "category-description",
                errors.description?.message,
              )}
              {...form.register("description")}
              maxLength={1000}
            />
          </MenuField>
          <MenuField
            id="category-order"
            label="Display order"
            error={errors.sortOrder?.message}
          >
            <Input
              type="number"
              min={0}
              step={1}
              {...fieldA11y("category-order", errors.sortOrder?.message)}
              {...form.register("sortOrder", { valueAsNumber: true })}
            />
          </MenuField>
        </FieldGroup>
        {errors.root?.message && (
          <p role="alert" className="text-sm text-destructive">
            {errors.root.message}
          </p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Save category"}
          </Button>
        </div>
      </form>
    </MenuSheet>
  );
}
