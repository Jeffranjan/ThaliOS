"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { orderMessage, orderTime } from "@/components/orders/order-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuditLogs } from "./settings-client";

const commonActions = [
  "RESTAURANT_PROFILE_UPDATED",
  "TAX_SETTINGS_UPDATED",
  "BILLING_SETTINGS_UPDATED",
  "INVOICE_PREFIX_UPDATED",
  "RECEIPT_SETTINGS_UPDATED",
  "PAYMENT_SETTINGS_UPDATED",
  "STAFF_CREATED",
  "STAFF_PROFILE_UPDATED",
  "STAFF_ROLE_UPDATED",
  "STAFF_ACTIVATED",
  "STAFF_DEACTIVATED",
  "ACCOUNT_PROFILE_UPDATED",
  "ACCOUNT_PASSWORD_CHANGED",
  "ORDER_SETTLED",
  "ORDER_CANCELLED",
];

export function AuditSection() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const query = useAuditLogs({
    action: action || undefined,
    page,
    pageSize: 20,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Audit Log</h2>
          <p className="text-sm text-muted-foreground">
            Read-only record of configuration, staff, order, and settlement
            actions.
          </p>
        </div>
        <select
          aria-label="Filter audit logs by action"
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All actions</option>
          {commonActions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </div>

      {query.isPending ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : query.isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          <span>{orderMessage(query.error)}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
                <tr>
                  {["When", "Action", "Actor", "Entity", "Details"].map(
                    (label) => (
                      <th
                        key={label}
                        scope="col"
                        className="px-3 py-3 font-medium whitespace-nowrap"
                      >
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y">
                {query.data.rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="p-8 text-center text-muted-foreground"
                    >
                      No audit entries match this filter.
                    </td>
                  </tr>
                )}
                {query.data.rows.map((row) => (
                  <tr
                    key={row.id}
                    className="align-top transition-colors duration-150 hover:bg-muted/35"
                  >
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      {orderTime(row.createdAt, query.data.timezone)}
                    </td>
                    <th
                      scope="row"
                      className="px-3 py-3 font-medium whitespace-nowrap"
                    >
                      <Badge variant="outline">{row.action}</Badge>
                    </th>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {row.actorName ?? "System"}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      {row.entityType}
                    </td>
                    <td className="max-w-md px-3 py-3 font-mono text-xs break-all text-muted-foreground">
                      {JSON.stringify(row.metadata)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
              {query.data.total} {query.data.total === 1 ? "entry" : "entries"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous audit page"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft />
              </Button>
              <span>Page {page}</span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Next audit page"
                disabled={page * query.data.pageSize >= query.data.total}
                onClick={() => setPage(page + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
