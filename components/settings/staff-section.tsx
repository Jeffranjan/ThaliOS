"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Search, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { useDebounced } from "@/components/menu/menu-client";
import {
  orderMessage,
  orderTime,
  workspaceRequest,
} from "@/components/orders/order-client";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  createStaffInput,
  staffRoles,
  updateStaffInput,
  type StaffMemberRow,
} from "@/lib/settings/model";
import { settingsKeys, useStaffList } from "./settings-client";

export function StaffSection({ currentAdminId }: { currentAdminId: string }) {
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search);
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [roleFilter, setRoleFilter] = useState<"all" | "ADMIN" | "CASHIER">(
    "all",
  );

  const list = useStaffList({
    search: debouncedSearch || undefined,
    status,
    role: roleFilter,
  });

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<"ADMIN" | "CASHIER">("CASHIER");
  const [newPassword, setNewPassword] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addError, setAddError] = useState("");

  const [editing, setEditing] = useState<StaffMemberRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState<"ADMIN" | "CASHIER">("CASHIER");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");

  const [toggling, setToggling] = useState<StaffMemberRow | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [toggleError, setToggleError] = useState("");

  function invalidateStaff() {
    void client.invalidateQueries({ queryKey: settingsKeys.staffRoot });
    void client.invalidateQueries({ queryKey: settingsKeys.auditRoot });
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const parsed = createStaffInput.safeParse({
      fullName: newName,
      email: newEmail,
      role: newRole,
      password: newPassword,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "Check the staff account details.";
      setAddError(msg);
      toast.error(msg, { id: "staff-create-error" });
      return;
    }
    setAddBusy(true);
    setAddError("");
    try {
      const created = await workspaceRequest<StaffMemberRow>(
        "/api/staff",
        "POST",
        parsed.data,
      );
      setAddOpen(false);
      setNewName("");
      setNewEmail("");
      setNewRole("CASHIER");
      setNewPassword("");
      invalidateStaff();
      toast.success(
        created.fullName +
          " added as " +
          (created.role === "ADMIN" ? "Admin" : "Cashier") +
          ".",
      );
    } catch (err) {
      const msg = orderMessage(err);
      setAddError(msg);
      toast.error(msg, { id: "staff-create-error" });
    } finally {
      setAddBusy(false);
    }
  }

  function openEdit(member: StaffMemberRow) {
    setEditing(member);
    setEditName(member.fullName);
    setEditRole(member.role);
    setEditError("");
  }

  async function handleEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const parsed = updateStaffInput.safeParse({
      fullName: editName,
      role: editRole,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "Check the staff profile values.";
      setEditError(msg);
      toast.error(msg, { id: "staff-edit-error" });
      return;
    }
    setEditBusy(true);
    setEditError("");
    try {
      const updated = await workspaceRequest<StaffMemberRow>(
        "/api/staff/" + editing.id,
        "PATCH",
        parsed.data,
      );
      setEditing(null);
      invalidateStaff();
      if (updated.id === currentAdminId)
        void client.invalidateQueries({ queryKey: settingsKeys.account });
      toast.success(updated.fullName + " updated.");
    } catch (err) {
      const msg = orderMessage(err);
      setEditError(msg);
      toast.error(msg, { id: "staff-edit-error" });
    } finally {
      setEditBusy(false);
    }
  }

  async function handleToggleStatus() {
    if (!toggling) return;
    setToggleBusy(true);
    setToggleError("");
    try {
      const nextActive = !toggling.isActive;
      const updated = await workspaceRequest<StaffMemberRow>(
        "/api/staff/" + toggling.id + "/status",
        "PATCH",
        { isActive: nextActive },
      );
      setToggling(null);
      invalidateStaff();
      toast.success(
        updated.fullName + (updated.isActive ? " activated." : " deactivated."),
      );
    } catch (err) {
      const msg = orderMessage(err);
      setToggleError(msg);
      toast.error(msg, { id: "staff-status-error" });
    } finally {
      setToggleBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Staff &amp; Access</h2>
          <p className="text-sm text-muted-foreground">
            Manage Admin and Cashier accounts. Deactivated staff lose access on
            their next request while historical orders and invoices stay intact.
          </p>
        </div>
        <Button
          onClick={() => {
            setAddError("");
            setAddOpen(true);
          }}
          disabled={list.data ? !list.data.provisioningConfigured : false}
        >
          <Plus aria-hidden="true" /> Add staff
        </Button>
      </div>

      {list.data && !list.data.provisioningConfigured && (
        <div
          role="note"
          className="flex items-start gap-2 rounded-xl border bg-muted/40 p-3 text-xs text-muted-foreground"
        >
          <ShieldAlert
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <p>
            New staff creation via the UI requires{" "}
            <code>SUPABASE_SECRET_KEY</code> to be configured on the server.
            Editing existing staff roles, names, and active status works without
            it.
          </p>
        </div>
      )}

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-3">
        <label className="grid gap-1 text-xs font-medium">
          Search staff
          <span className="relative">
            <Search
              aria-hidden="true"
              className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              className="pl-9"
              placeholder="Name or email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </span>
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Role
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={roleFilter}
            onChange={(event) => {
              const v = event.target.value;
              if (v === "all" || v === "ADMIN" || v === "CASHIER")
                setRoleFilter(v);
            }}
          >
            <option value="all">All roles</option>
            <option value="ADMIN">Admin</option>
            <option value="CASHIER">Cashier</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium">
          Account status
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={status}
            onChange={(event) => {
              const v = event.target.value;
              if (v === "all" || v === "active" || v === "inactive")
                setStatus(v);
            }}
          >
            <option value="all">All accounts</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>

      {list.isPending ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : list.isError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm text-destructive"
        >
          <span>{orderMessage(list.error)}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void list.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b bg-muted/45 text-xs text-muted-foreground">
              <tr>
                {[
                  "Full name",
                  "Email",
                  "Role",
                  "Status",
                  "Created",
                  "Actions",
                ].map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="px-3 py-3 font-medium whitespace-nowrap"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {list.data.rows.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="p-8 text-center text-muted-foreground"
                  >
                    No staff accounts match these filters.
                  </td>
                </tr>
              )}
              {list.data.rows.map((member) => {
                const isSelf = member.id === currentAdminId;
                const isLastAdmin =
                  member.role === "ADMIN" &&
                  member.isActive &&
                  list.data.activeAdminCount <= 1;
                return (
                  <tr
                    key={member.id}
                    className="align-middle transition-colors duration-150 hover:bg-muted/35"
                  >
                    <th scope="row" className="px-3 py-3 font-medium">
                      {member.fullName}
                      {isSelf && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          (You)
                        </span>
                      )}
                    </th>
                    <td className="px-3 py-3 break-all text-muted-foreground">
                      {member.email}
                    </td>
                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          member.role === "ADMIN" ? "default" : "outline"
                        }
                      >
                        {member.role === "ADMIN" ? "Admin" : "Cashier"}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">
                      <Badge
                        variant="outline"
                        className={
                          member.isActive
                            ? "border-success/30 bg-success/15 text-success"
                            : "border-destructive/30 bg-destructive/15 text-destructive"
                        }
                      >
                        {member.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-muted-foreground">
                      {orderTime(member.createdAt, list.data.timezone)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openEdit(member)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant={member.isActive ? "ghost" : "outline"}
                          size="sm"
                          disabled={isSelf || isLastAdmin}
                          title={
                            isSelf
                              ? "You cannot deactivate your own account"
                              : isLastAdmin
                                ? "At least one active Admin must remain"
                                : undefined
                          }
                          onClick={() => {
                            setToggleError("");
                            setToggling(member);
                          }}
                        >
                          {member.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Sheet
        open={addOpen}
        onOpenChange={(open) => {
          if (!addBusy) setAddOpen(open);
        }}
      >
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Add staff account</SheetTitle>
            <SheetDescription>
              Provision a new Admin or Cashier with a temporary password.
              Deliver the password privately and ask them to change it in My
              Account.
            </SheetDescription>
          </SheetHeader>
          <form
            onSubmit={(event) => void handleCreate(event)}
            className="flex flex-1 flex-col gap-4 px-4"
          >
            <label className="grid gap-1 text-sm font-medium">
              Full name
              <Input
                value={newName}
                maxLength={120}
                disabled={addBusy}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Email address
              <Input
                type="email"
                value={newEmail}
                maxLength={320}
                disabled={addBusy}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Role
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={newRole}
                disabled={addBusy}
                onChange={(e) => {
                  const next = staffRoles.find((r) => r === e.target.value);
                  if (next) setNewRole(next);
                }}
              >
                <option value="CASHIER">Cashier (POS, Orders, Invoices)</option>
                <option value="ADMIN">
                  Admin (Full workspace &amp; settings)
                </option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Temporary password (min 8 chars)
              <Input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                disabled={addBusy}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </label>
            {addError && (
              <p role="alert" className="text-sm text-destructive">
                {addError}
              </p>
            )}
            <SheetFooter className="mt-auto px-0">
              <Button
                type="button"
                variant="outline"
                disabled={addBusy}
                onClick={() => setAddOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={addBusy}>
                {addBusy ? "Creating…" : "Create account"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Sheet
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!editBusy && !open) setEditing(null);
        }}
      >
        <SheetContent className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Edit staff member</SheetTitle>
            <SheetDescription>{editing?.email}</SheetDescription>
          </SheetHeader>
          <form
            onSubmit={(event) => void handleEdit(event)}
            className="flex flex-1 flex-col gap-4 px-4"
          >
            <label className="grid gap-1 text-sm font-medium">
              Full name
              <Input
                value={editName}
                maxLength={120}
                disabled={editBusy}
                onChange={(e) => setEditName(e.target.value)}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Role
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={editRole}
                disabled={editBusy || editing?.id === currentAdminId}
                onChange={(e) => {
                  const next = staffRoles.find((r) => r === e.target.value);
                  if (next) setEditRole(next);
                }}
              >
                <option value="CASHIER">Cashier</option>
                <option value="ADMIN">Admin</option>
              </select>
              {editing?.id === currentAdminId && (
                <span className="text-xs font-normal text-muted-foreground">
                  Ask another active Admin to change your own role.
                </span>
              )}
            </label>
            {editing && editRole !== editing.role && (
              <p className="rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
                Role changes take effect immediately on the staff member&apos;s
                next protected request.
              </p>
            )}
            {editError && (
              <p role="alert" className="text-sm text-destructive">
                {editError}
              </p>
            )}
            <SheetFooter className="mt-auto px-0">
              <Button
                type="button"
                variant="outline"
                disabled={editBusy}
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={editBusy}>
                {editBusy ? "Saving…" : "Save changes"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={Boolean(toggling)}
        onOpenChange={(open) => {
          if (!toggleBusy && !open) setToggling(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {toggling?.isActive
                ? `Deactivate ${toggling.fullName}?`
                : `Activate ${toggling?.fullName}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {toggling?.isActive
                ? "This immediately blocks access to protected pages and APIs on their next request while preserving all historical orders, invoices, and audit logs."
                : "Restores access according to their assigned role."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {toggleError && (
            <p role="alert" className="text-sm text-destructive">
              {toggleError}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={toggleBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={toggleBusy}
              onClick={(e) => {
                e.preventDefault();
                void handleToggleStatus();
              }}
            >
              {toggleBusy
                ? "Updating…"
                : toggling?.isActive
                  ? "Deactivate"
                  : "Activate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
