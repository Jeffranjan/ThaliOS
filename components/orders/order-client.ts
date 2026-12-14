"use client";

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryPath } from "@/components/menu/menu-client";
import type { OrderDetails, OrderList, OrderQuery } from "@/lib/orders/model";

export class OrderRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

type Envelope<T> =
  | { success: true; data: T }
  | {
      success: false;
      error: { code: string; message: string; details?: unknown };
    };

export async function orderRequest<T>(
  path = "",
  method = "GET",
  body?: object,
  signal?: AbortSignal,
) {
  return workspaceRequest<T>("/api/orders" + path, method, body, signal);
}

export async function workspaceRequest<T>(
  path: string,
  method = "GET",
  body?: object,
  signal?: AbortSignal,
) {
  const response = await fetch(path, {
    method,
    signal,
    ...(body && {
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    }),
  });
  if (!response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The server response could not be read. Try again.");
  }
  const result: Envelope<T> = await response.json();
  if (!result.success)
    throw new OrderRequestError(
      result.error.code,
      result.error.message,
      response.status,
      result.error.details,
    );
  if (!response.ok) throw new Error("The order request failed. Try again.");
  return result.data;
}

export const orderKeys = {
  lists: ["orders", "list"] as const,
  list: (filters: Partial<OrderQuery>) => ["orders", "list", filters] as const,
  detail: (id: string) => ["orders", "detail", id] as const,
};

export function orderListOptions(filters: Partial<OrderQuery>) {
  return queryOptions({
    queryKey: orderKeys.list(filters),
    queryFn: ({ signal }) =>
      orderRequest<OrderList>(queryPath("", filters), "GET", undefined, signal),
    staleTime: filters.status === "COMPLETED" ? 60_000 : 10_000,
  });
}

export function useOrderList(filters: Partial<OrderQuery>, enabled = true) {
  return useQuery({ ...orderListOptions(filters), enabled });
}

export function useOrderDetail(id: string) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: ({ signal }) =>
      orderRequest<OrderDetails>("/" + id, "GET", undefined, signal),
    staleTime: 10_000,
    retry: false,
  });
}

export function useRecordOrder() {
  const client = useQueryClient();
  return (order: OrderDetails) => {
    client.setQueryData<OrderDetails>(orderKeys.detail(order.id), (prior) =>
      prior && prior.version > order.version ? prior : order,
    );
    void client.invalidateQueries({ queryKey: orderKeys.lists });
    void client.invalidateQueries({ queryKey: orderKeys.detail(order.id) });
    void client.invalidateQueries({ queryKey: ["dashboard"] });
    void client.invalidateQueries({ queryKey: ["reports"] });
  };
}

export function orderMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "The order request failed. Try again.";
}

export function orderTime(value: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}
