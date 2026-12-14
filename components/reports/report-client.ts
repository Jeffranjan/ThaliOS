"use client";

import { useQuery } from "@tanstack/react-query";
import { queryPath } from "@/components/menu/menu-client";
import { workspaceRequest } from "@/components/orders/order-client";
import type {
  CancellationReportResponse, CategoryReportResponse, DashboardData, ItemReportResponse,
  PaymentReportResponse, ReportType, SalesReportResponse, TaxReportResponse,
} from "@/lib/reports/model";

export const reportKeys = {
  dashboardRoot: ["dashboard"] as const,
  dashboard: (startDate?: string, endDate?: string) => ["dashboard", startDate ?? "today", endDate ?? "today"] as const,
  reportsRoot: ["reports"] as const,
  sales: (params: object) => ["reports", "sales", params] as const,
  items: (params: object) => ["reports", "items", params] as const,
  categories: (params: object) => ["reports", "categories", params] as const,
  payments: (params: object) => ["reports", "payments", params] as const,
  taxes: (startDate?: string, endDate?: string) => ["reports", "taxes", startDate ?? "today", endDate ?? "today"] as const,
  cancellations: (params: object) => ["reports", "cancellations", params] as const,
};

export function useDashboard(startDate: string | undefined, endDate: string | undefined, enabled = true) {
  return useQuery({
    queryKey: reportKeys.dashboard(startDate, endDate),
    queryFn: () => workspaceRequest<DashboardData>("/api/dashboard" + queryPath("", { startDate, endDate })),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useSalesReport(
  params: { startDate?: string; endDate?: string; sortOrder: "asc" | "desc"; page: number; pageSize: number },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.sales(params),
    queryFn: () => workspaceRequest<SalesReportResponse>("/api/reports/sales" + queryPath("", params)),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useItemReport(
  params: {
    startDate?: string;
    endDate?: string;
    search?: string;
    categoryId?: string;
    sortBy: "quantitySold" | "salesPaise" | "itemName";
    sortOrder: "asc" | "desc";
    page: number;
    pageSize: number;
  },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.items(params),
    queryFn: () => workspaceRequest<ItemReportResponse>("/api/reports/items" + queryPath("", params)),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useCategoryReport(
  params: { startDate?: string; endDate?: string; sortBy: "salesPaise" | "quantitySold" | "categoryName"; sortOrder: "asc" | "desc" },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.categories(params),
    queryFn: () => workspaceRequest<CategoryReportResponse>("/api/reports/categories" + queryPath("", params)),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function usePaymentReport(
  params: { startDate?: string; endDate?: string; paymentMethod?: "CASH" | "UPI" | "CARD"; page: number; pageSize: number },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.payments(params),
    queryFn: () => workspaceRequest<PaymentReportResponse>("/api/reports/payments" + queryPath("", params)),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useTaxReport(startDate: string | undefined, endDate: string | undefined, enabled = true) {
  return useQuery({
    queryKey: reportKeys.taxes(startDate, endDate),
    queryFn: () => workspaceRequest<TaxReportResponse>("/api/reports/taxes" + queryPath("", { startDate, endDate })),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useCancellationReport(
  params: { startDate?: string; endDate?: string; page: number; pageSize: number },
  enabled = true,
) {
  return useQuery({
    queryKey: reportKeys.cancellations(params),
    queryFn: () => workspaceRequest<CancellationReportResponse>("/api/reports/cancellations" + queryPath("", params)),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function exportReportUrl(
  type: ReportType,
  params: {
    startDate?: string;
    endDate?: string;
    search?: string;
    categoryId?: string;
    paymentMethod?: string;
    sortBy?: string;
    sortOrder?: "asc" | "desc";
  },
) {
  return "/api/reports/export" + queryPath("", { type, ...params });
}
