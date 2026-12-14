"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { menuKeys, queryPath } from "@/components/menu/menu-client";
import { workspaceRequest } from "@/components/orders/order-client";
import type {
  AccountProfile,
  AuditLogResponse,
  RestaurantSettingsState,
  StaffListResponse,
} from "@/lib/settings/model";

export const settingsKeys = {
  state: ["settings", "state"] as const,
  staffRoot: ["settings", "staff"] as const,
  staff: (filters: object) => ["settings", "staff", filters] as const,
  account: ["account", "me"] as const,
  auditRoot: ["settings", "audit"] as const,
  audit: (filters: object) => ["settings", "audit", filters] as const,
};

export function useSettingsState() {
  return useQuery({
    queryKey: settingsKeys.state,
    queryFn: ({ signal }) =>
      workspaceRequest<RestaurantSettingsState>(
        "/api/settings",
        "GET",
        undefined,
        signal,
      ),
    staleTime: 60_000,
  });
}

export function useStaffList(filters: {
  search?: string;
  status: string;
  role: string;
}) {
  return useQuery({
    queryKey: settingsKeys.staff(filters),
    queryFn: () =>
      workspaceRequest<StaffListResponse>(
        "/api/staff" + queryPath("", filters),
      ),
  });
}

export function useAccountProfile() {
  return useQuery({
    queryKey: settingsKeys.account,
    queryFn: () => workspaceRequest<AccountProfile>("/api/account"),
  });
}

export function useAuditLogs(
  filters: { action?: string; page: number; pageSize: number },
  enabled = true,
) {
  return useQuery({
    queryKey: settingsKeys.audit(filters),
    queryFn: () =>
      workspaceRequest<AuditLogResponse>(
        "/api/settings/audit" + queryPath("", filters),
      ),
    enabled,
  });
}

export function useInvalidateSettings() {
  const client = useQueryClient();
  return (options?: { taxChanged?: boolean }) => {
    void client.invalidateQueries({ queryKey: settingsKeys.state });
    void client.invalidateQueries({ queryKey: settingsKeys.auditRoot });
    void client.invalidateQueries({ queryKey: ["billing", "preview"] });
    if (options?.taxChanged) {
      void client.invalidateQueries({ queryKey: menuKeys.all });
    }
  };
}
