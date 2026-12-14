"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  orderMessage,
  workspaceRequest,
} from "@/components/orders/order-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { AccountProfile } from "@/lib/settings/model";
import { changePasswordInput, updateAccountInput } from "@/lib/settings/model";
import { settingsKeys, useAccountProfile } from "./settings-client";

export function AccountView({ embedded = false }: { embedded?: boolean }) {
  const query = useAccountProfile();
  const client = useQueryClient();
  const [draftName, setDraftName] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const fullName = draftName ?? query.data?.fullName ?? "";

  async function saveName(event: React.FormEvent) {
    event.preventDefault();
    const parsed = updateAccountInput.safeParse({ fullName });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "Enter a valid display name.";
      setNameError(msg);
      toast.error(msg, { id: "account-name-error" });
      return;
    }
    setSavingName(true);
    setNameError("");
    try {
      const updated = await workspaceRequest<AccountProfile>(
        "/api/account",
        "PATCH",
        parsed.data,
      );
      client.setQueryData(settingsKeys.account, updated);
      setDraftName(null);
      void client.invalidateQueries({ queryKey: settingsKeys.staffRoot });
      toast.success("Account profile updated.");
    } catch (err) {
      const msg = orderMessage(err);
      setNameError(msg);
      toast.error(msg, { id: "account-name-error" });
    } finally {
      setSavingName(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    const parsed = changePasswordInput.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "Check your password entries.";
      setPasswordError(msg);
      toast.error(msg, { id: "account-password-error" });
      return;
    }
    setSavingPassword(true);
    setPasswordError("");
    try {
      await workspaceRequest<{ updated: true }>(
        "/api/account/password",
        "POST",
        parsed.data,
      );
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated.");
    } catch (err) {
      const msg = orderMessage(err);
      setPasswordError(msg);
      toast.error(msg, { id: "account-password-error" });
    } finally {
      setSavingPassword(false);
    }
  }

  if (query.isPending) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (query.isError) {
    return (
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
    );
  }

  const profile = query.data;
  const nameDirty = profile ? fullName.trim() !== profile.fullName : false;

  return (
    <div className="space-y-6">
      {!embedded && (
        <header>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            My Account
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your personal display name and sign-in password.
          </p>
        </header>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Profile</CardTitle>
              <CardDescription>
                Your role and status are managed by a restaurant Administrator.
              </CardDescription>
            </div>
            <Badge variant="secondary">
              {profile.role === "ADMIN" ? "Admin" : "Cashier"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void saveName(event)}
            className="max-w-md space-y-4"
          >
            <label className="grid gap-1 text-sm font-medium">
              Email address
              <Input value={profile.email} disabled readOnly />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Full name
              <Input
                value={fullName}
                maxLength={120}
                disabled={savingName}
                onChange={(event) => {
                  setDraftName(event.target.value);
                  setNameError("");
                }}
              />
            </label>
            {nameError && (
              <p role="alert" className="text-sm text-destructive">
                {nameError}
              </p>
            )}
            <Button type="submit" disabled={savingName || !nameDirty}>
              {savingName ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>
            Verify your current password before setting a new one (minimum 8
            characters).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void savePassword(event)}
            className="max-w-md space-y-4"
          >
            <label className="grid gap-1 text-sm font-medium">
              Current password
              <Input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                disabled={savingPassword}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  setPasswordError("");
                }}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              New password
              <Input
                type="password"
                autoComplete="new-password"
                value={newPassword}
                disabled={savingPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  setPasswordError("");
                }}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Confirm new password
              <Input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                disabled={savingPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  setPasswordError("");
                }}
              />
            </label>
            {passwordError && (
              <p role="alert" className="text-sm text-destructive">
                {passwordError}
              </p>
            )}
            <Button
              type="submit"
              disabled={
                savingPassword ||
                !currentPassword ||
                !newPassword ||
                !confirmPassword
              }
            >
              {savingPassword ? "Updating…" : "Update password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
