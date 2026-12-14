"use client";

import { useEffect, useState } from "react";
import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import type { CategoryQuery, ItemQuery, MenuCatalog } from "@/lib/menu/model";

type ApiEnvelope<T> =
  | { success: true; data: T }
  | { success: false; error: { code: string; message: string } };

export class MenuRequestError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function menuRequest<T>(
  path: string,
  {
    signal,
    method = "GET",
    body,
  }: {
    signal?: AbortSignal;
    method?: "GET" | "POST" | "PATCH";
    body?: object;
  } = {},
) {
  const response = await fetch("/api/menu" + path, {
    method,
    signal,
    ...(body && {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new MenuRequestError(
      "INVALID_RESPONSE",
      "Could not load the menu. Try again.",
    );
  }
  const result: ApiEnvelope<T> = await response.json();
  if (!result.success)
    throw new MenuRequestError(result.error.code, result.error.message);
  if (!response.ok)
    throw new MenuRequestError(
      "INVALID_RESPONSE",
      "The menu request did not succeed.",
    );
  return result.data;
}

export const menuKeys = {
  all: ["menu"] as const,
  categories: (filters: Partial<CategoryQuery>) =>
    ["menu", "categories", "list", filters] as const,
  category: (id: string) => ["menu", "categories", "detail", id] as const,
  items: (filters: Partial<ItemQuery>) =>
    ["menu", "items", "list", filters] as const,
  item: (id: string) => ["menu", "items", "detail", id] as const,
  catalog: () => ["menu", "catalog"] as const,
};

export function catalogOptions() {
  return queryOptions({
    queryKey: menuKeys.catalog(),
    queryFn: ({ signal }) => menuRequest<MenuCatalog>("/catalog", { signal }),
    staleTime: 120_000,
  });
}

export function queryPath(path: string, filters: object) {
  const query = new URLSearchParams();
  Object.entries(filters).forEach(([name, value]) => {
    if (value !== undefined && value !== "") query.set(name, String(value));
  });
  return path + "?" + query;
}

export function useDebounced(value: string) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 250);
    return () => window.clearTimeout(timer);
  }, [value]);
  return settled;
}

export function messageFor(error: unknown) {
  return error instanceof MenuRequestError
    ? error.message
    : "The menu request failed. Try again.";
}

export function useMenuMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      path,
      method = "PATCH",
      body,
    }: {
      path: string;
      method?: "POST" | "PATCH";
      body?: object;
    }) => menuRequest<{ id: string }>(path, { method, body }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: menuKeys.all });
    },
  });
}

export function menuToast(error: unknown) {
  toast.error(messageFor(error));
}
