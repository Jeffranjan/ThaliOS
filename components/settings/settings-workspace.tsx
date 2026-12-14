"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Building2,
  CreditCard,
  History,
  Percent,
  Printer,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useWorkspaceGuard } from "@/components/layouts/workspace-navigation";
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
import { Switch } from "@/components/ui/switch";
import { calculateBill } from "@/lib/billing/calculate";
import { emptyAdjustments, type BillPolicy } from "@/lib/billing/model";
import {
  printFormatLabels,
  printFormats,
  type PrintFormat,
} from "@/lib/billing/print";
import { formatPrice, parseHundredths } from "@/lib/menu/model";
import {
  billingSettingsInput,
  generalSettingsInput,
  paymentSettingsInput,
  receiptSettingsInput,
  taxSettingsInput,
  type RestaurantSettingsState,
} from "@/lib/settings/model";
import { AccountView } from "./account-view";
import { AuditSection } from "./audit-section";
import { ReceiptPreviewCard } from "./receipt-preview-card";
import { useInvalidateSettings, useSettingsState } from "./settings-client";
import { StaffSection } from "./staff-section";

type SectionId =
  | "general"
  | "tax-billing"
  | "receipts"
  | "payments"
  | "staff"
  | "account"
  | "audit";

const sections: Array<{
  id: SectionId;
  label: string;
  icon: typeof Building2;
}> = [
  { id: "general", label: "General", icon: Building2 },
  { id: "tax-billing", label: "Tax & Billing", icon: Percent },
  { id: "receipts", label: "Receipts & Printing", icon: Printer },
  { id: "payments", label: "Payments", icon: CreditCard },
  { id: "staff", label: "Staff & Access", icon: Users },
  { id: "account", label: "My Account", icon: UserRound },
  { id: "audit", label: "Audit Log", icon: History },
];

const bpsToPercentInput = (bps: number | null) =>
  bps === null ? "" : (bps / 100).toFixed(bps % 100 === 0 ? 0 : 2);
const sampleUuid = "00000000-0000-4000-8000-000000000001";

function TaxExamplePreview({
  rateBps,
  inclusive,
  taxMode,
}: {
  rateBps: number | null;
  inclusive: boolean;
  taxMode: "UNREGISTERED" | "INTRA_STATE" | "INTER_STATE";
}) {
  if (taxMode === "UNREGISTERED") {
    return (
      <p className="rounded-lg border bg-muted/35 p-3 text-xs text-muted-foreground">
        Unregistered mode bills zero GST across items. Menu items with non-zero
        saved tax rates cannot be billed until a GST-registered mode is enabled.
      </p>
    );
  }
  const effectiveRate = rateBps ?? 0;
  const policy: BillPolicy = {
    issuer: {
      name: "Preview",
      legalName: null,
      address: "Address",
      phone: null,
      email: null,
      gstin: "29ABCDE1234F1Z5",
      currency: "INR",
      timezone: "Asia/Kolkata",
      invoicePrefix: "TH",
      taxMode,
    },
    rounding: { mode: "none", incrementPaise: null },
    packagingTax: null,
    deliveryTax: null,
  };
  const bill = calculateBill(
    [
      {
        orderItemId: sampleUuid,
        menuItemId: sampleUuid,
        menuItemVariantId: null,
        categoryId: sampleUuid,
        categoryName: "Preview",
        itemName: "Sample Item",
        itemCode: "S1",
        variantName: null,
        quantity: 1,
        unitPricePaise: 10_000,
        taxRateBps: effectiveRate,
        taxInclusive: inclusive,
        notes: null,
      },
    ],
    "DINE_IN",
    emptyAdjustments,
    policy,
  );
  return (
    <div className="rounded-lg border bg-muted/35 p-3 text-xs text-muted-foreground tabular-nums">
      <p className="font-medium text-foreground">
        Example on ₹100.00 selling price ({effectiveRate / 100}% GST,{" "}
        {inclusive ? "inclusive" : "exclusive"})
      </p>
      <p className="mt-1">
        Taxable value: {formatPrice(bill.totals.taxablePaise)} · Tax:{" "}
        {formatPrice(bill.totals.taxPaise)} · Payable:{" "}
        <strong>{formatPrice(bill.totals.grandTotalPaise)}</strong>
      </p>
    </div>
  );
}

function GeneralForm({
  state,
  onDirty,
  onSaved,
}: {
  state: RestaurantSettingsState;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const s = state.settings;
  const [name, setName] = useState(s?.restaurantName ?? "");
  const [legal, setLegal] = useState(s?.legalBusinessName ?? "");
  const [address, setAddress] = useState(s?.address ?? "");
  const [phone, setPhone] = useState(s?.phone ?? "");
  const [email, setEmail] = useState(s?.email ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const dirty =
    name.trim() !== (s?.restaurantName ?? "") ||
    (legal.trim() || null) !== (s?.legalBusinessName ?? null) ||
    (address.trim() || null) !== (s?.address ?? null) ||
    (phone.trim() || null) !== (s?.phone ?? null) ||
    (email.trim() || null) !== (s?.email ?? null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = generalSettingsInput.safeParse({
      version: s?.version ?? null,
      restaurantName: name,
      legalBusinessName: legal,
      address,
      phone,
      email,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ??
        "Check the restaurant profile fields.";
      setError(msg);
      toast.error(msg, { id: "settings-general-error" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await workspaceRequest<RestaurantSettingsState>(
        "/api/settings/general",
        "PATCH",
        parsed.data,
      );
      onDirty(false);
      onSaved();
      toast.success("General restaurant profile saved.");
    } catch (err) {
      const msg = orderMessage(err);
      setError(msg);
      toast.error(msg, { id: "settings-general-error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Restaurant profile</CardTitle>
          <CardDescription>
            Printed on newly issued invoices and thermal receipts. Existing
            finalized invoices keep their original restaurant snapshot.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void submit(event)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Restaurant display name *
                <Input
                  value={name}
                  maxLength={150}
                  disabled={busy}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError("");
                    onDirty(true);
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Legal business name
                <Input
                  value={legal}
                  maxLength={300}
                  disabled={busy}
                  onChange={(e) => {
                    setLegal(e.target.value);
                    setError("");
                    onDirty(true);
                  }}
                />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Business address
              <textarea
                className="min-h-20 rounded-md border bg-background p-2 text-sm"
                value={address}
                maxLength={1000}
                disabled={busy}
                onChange={(e) => {
                  setAddress(e.target.value);
                  setError("");
                  onDirty(true);
                }}
              />
              <span className="text-xs font-normal text-muted-foreground">
                Required before enabling GST-registered billing.
              </span>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Phone number
                <Input
                  type="tel"
                  value={phone}
                  maxLength={40}
                  disabled={busy}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    setError("");
                    onDirty(true);
                  }}
                />
              </label>
              <label className="grid gap-1 text-sm font-medium">
                Email address
                <Input
                  type="email"
                  value={email}
                  maxLength={320}
                  disabled={busy}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError("");
                    onDirty(true);
                  }}
                />
              </label>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy || (!dirty && Boolean(s))}>
              {busy
                ? "Saving…"
                : s
                  ? "Save general settings"
                  : "Initialize restaurant profile"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regional settings</CardTitle>
          <CardDescription>
            Currency and business timezone are locked to preserve consistent
            integer-paise amounts and midnight report boundaries.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            Currency
            <Input value={s?.currency ?? "INR"} readOnly disabled />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Business timezone
            <Input value={s?.timezone ?? "Asia/Kolkata"} readOnly disabled />
          </label>
        </CardContent>
      </Card>
    </div>
  );
}

function TaxAndBillingForms({
  state,
  onDirty,
  onSaved,
}: {
  state: RestaurantSettingsState;
  onDirty: (dirty: boolean) => void;
  onSaved: (taxChanged: boolean) => void;
}) {
  const s = state.settings;
  const disabledAll = !s;

  const [taxMode, setTaxMode] = useState<
    "UNREGISTERED" | "INTRA_STATE" | "INTER_STATE"
  >(s?.billingTaxMode ?? "UNREGISTERED");
  const [gstin, setGstin] = useState(s?.gstin ?? "");
  const [defaultRate, setDefaultRate] = useState(
    bpsToPercentInput(s?.defaultTaxRateBps ?? null),
  );
  const [defaultInclusive, setDefaultInclusive] = useState(
    s?.defaultTaxInclusive ?? false,
  );
  const [pkgRate, setPkgRate] = useState(
    bpsToPercentInput(s?.packagingTaxRateBps ?? null),
  );
  const [pkgInclusive, setPkgInclusive] = useState(
    s?.packagingTaxInclusive ?? false,
  );
  const [delRate, setDelRate] = useState(
    bpsToPercentInput(s?.deliveryTaxRateBps ?? null),
  );
  const [delInclusive, setDelInclusive] = useState(
    s?.deliveryTaxInclusive ?? false,
  );
  const [taxBusy, setTaxBusy] = useState(false);
  const [taxError, setTaxError] = useState("");

  const [prefix, setPrefix] = useState(s?.invoicePrefix ?? "TH");
  const [roundingMode, setRoundingMode] = useState<
    "none" | "nearest" | "up" | "down"
  >(s?.roundingMode ?? "none");
  const [roundingIncrement, setRoundingIncrement] = useState(
    s?.roundingIncrementPaise ? String(s.roundingIncrementPaise) : "100",
  );
  const [billBusy, setBillBusy] = useState(false);
  const [billError, setBillError] = useState("");

  const previewRateBps =
    defaultRate.trim() === "" ? null : parseHundredths(defaultRate, 10_000);

  async function saveTax(event: React.FormEvent) {
    event.preventDefault();
    if (!s) return;
    const defBps =
      defaultRate.trim() === "" ? null : parseHundredths(defaultRate, 10_000);
    const pBps =
      pkgRate.trim() === "" ? null : parseHundredths(pkgRate, 10_000);
    const dBps =
      delRate.trim() === "" ? null : parseHundredths(delRate, 10_000);
    if (
      (defaultRate.trim() !== "" && defBps === null) ||
      (pkgRate.trim() !== "" && pBps === null) ||
      (delRate.trim() !== "" && dBps === null)
    ) {
      const msg =
        "Enter valid tax percentages between 0 and 100 (up to 2 decimal places).";
      setTaxError(msg);
      toast.error(msg, { id: "settings-tax-error" });
      return;
    }
    const parsed = taxSettingsInput.safeParse({
      version: s.version,
      billingTaxMode: taxMode,
      gstin: taxMode === "UNREGISTERED" ? null : gstin,
      defaultTaxRateBps: defBps,
      defaultTaxInclusive: defaultInclusive,
      packagingTaxRateBps: pBps,
      packagingTaxInclusive: pBps === null ? null : pkgInclusive,
      deliveryTaxRateBps: dBps,
      deliveryTaxInclusive: dBps === null ? null : delInclusive,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ??
        "Check the tax configuration fields.";
      setTaxError(msg);
      toast.error(msg, { id: "settings-tax-error" });
      return;
    }
    setTaxBusy(true);
    setTaxError("");
    try {
      await workspaceRequest<RestaurantSettingsState>(
        "/api/settings/tax",
        "PATCH",
        parsed.data,
      );
      onDirty(false);
      onSaved(true);
      toast.success(
        "Tax settings saved. Menu defaults and new bill previews now reflect this configuration.",
      );
    } catch (err) {
      const msg = orderMessage(err);
      setTaxError(msg);
      toast.error(msg, { id: "settings-tax-error" });
    } finally {
      setTaxBusy(false);
    }
  }

  async function saveBilling(event: React.FormEvent) {
    event.preventDefault();
    if (!s) return;
    const increment =
      roundingMode === "none" ? null : Number(roundingIncrement.trim());
    if (
      roundingMode !== "none" &&
      (!Number.isInteger(increment) || (increment ?? 0) <= 0)
    ) {
      const msg =
        "Enter a positive whole-number rounding increment in paise (e.g. 100 for ₹1).";
      setBillError(msg);
      toast.error(msg, { id: "settings-billing-error" });
      return;
    }
    const parsed = billingSettingsInput.safeParse({
      version: s.version,
      invoicePrefix: prefix,
      roundingMode,
      roundingIncrementPaise: increment,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ??
        "Check the billing configuration fields.";
      setBillError(msg);
      toast.error(msg, { id: "settings-billing-error" });
      return;
    }
    setBillBusy(true);
    setBillError("");
    try {
      await workspaceRequest<RestaurantSettingsState>(
        "/api/settings/billing",
        "PATCH",
        parsed.data,
      );
      onDirty(false);
      onSaved(false);
      toast.success("Billing and invoice numbering settings saved.");
    } catch (err) {
      const msg = orderMessage(err);
      setBillError(msg);
      toast.error(msg, { id: "settings-billing-error" });
    } finally {
      setBillBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Tax &amp; GST configuration</CardTitle>
          <CardDescription>
            Configures ThaliOS billing tax treatment and default menu tax
            inheritance. Historical order snapshots and issued invoices are
            never modified.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void saveTax(event)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                GST registration &amp; tax mode
                <select
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={taxMode}
                  disabled={disabledAll || taxBusy}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (
                      next === "UNREGISTERED" ||
                      next === "INTRA_STATE" ||
                      next === "INTER_STATE"
                    ) {
                      setTaxMode(next);
                      setTaxError("");
                      onDirty(true);
                    }
                  }}
                >
                  <option value="UNREGISTERED">Unregistered (no GST)</option>
                  <option value="INTRA_STATE">
                    Intra-state GST (CGST + SGST)
                  </option>
                  <option value="INTER_STATE">Inter-state GST (IGST)</option>
                </select>
              </label>

              <label className="grid gap-1 text-sm font-medium">
                GSTIN {taxMode !== "UNREGISTERED" ? "*" : "(unregistered)"}
                <Input
                  value={taxMode === "UNREGISTERED" ? "" : gstin}
                  maxLength={15}
                  placeholder={
                    taxMode === "UNREGISTERED"
                      ? "Not applicable"
                      : "29ABCDE1234F1Z5"
                  }
                  disabled={
                    disabledAll || taxBusy || taxMode === "UNREGISTERED"
                  }
                  onChange={(e) => {
                    setGstin(e.target.value.toUpperCase());
                    setTaxError("");
                    onDirty(true);
                  }}
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Default item GST rate (%)
                <Input
                  inputMode="decimal"
                  placeholder="Leave blank if unset (e.g. 5)"
                  value={defaultRate}
                  disabled={disabledAll || taxBusy}
                  onChange={(e) => {
                    setDefaultRate(e.target.value);
                    setTaxError("");
                    onDirty(true);
                  }}
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Inherited by menu items whose tax rate is unset. Explicit item
                  overrides (including 0%) remain intact.
                </span>
              </label>
              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <div>
                  <p className="text-sm font-medium">
                    Default tax-inclusive pricing
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Selling prices already include GST when enabled.
                  </p>
                </div>
                <Switch
                  aria-label="Default tax-inclusive pricing"
                  checked={defaultInclusive}
                  disabled={disabledAll || taxBusy}
                  onCheckedChange={(checked) => {
                    setDefaultInclusive(checked);
                    onDirty(true);
                  }}
                />
              </div>
            </div>

            <TaxExamplePreview
              rateBps={previewRateBps}
              inclusive={defaultInclusive}
              taxMode={taxMode}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-medium">Packaging charge tax</p>
                <label className="grid gap-1 text-xs">
                  GST rate (%) — blank if unused
                  <Input
                    inputMode="decimal"
                    value={pkgRate}
                    disabled={disabledAll || taxBusy}
                    onChange={(e) => {
                      setPkgRate(e.target.value);
                      onDirty(true);
                    }}
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span>Tax included in packaging charge</span>
                  <Switch
                    aria-label="Packaging tax inclusive"
                    checked={pkgInclusive}
                    disabled={disabledAll || taxBusy || pkgRate.trim() === ""}
                    onCheckedChange={(checked) => {
                      setPkgInclusive(checked);
                      onDirty(true);
                    }}
                  />
                </label>
              </div>

              <div className="space-y-2 rounded-lg border p-3">
                <p className="text-sm font-medium">Delivery charge tax</p>
                <label className="grid gap-1 text-xs">
                  GST rate (%) — blank if unused
                  <Input
                    inputMode="decimal"
                    value={delRate}
                    disabled={disabledAll || taxBusy}
                    onChange={(e) => {
                      setDelRate(e.target.value);
                      onDirty(true);
                    }}
                  />
                </label>
                <label className="flex items-center justify-between text-xs">
                  <span>Tax included in delivery charge</span>
                  <Switch
                    aria-label="Delivery tax inclusive"
                    checked={delInclusive}
                    disabled={disabledAll || taxBusy || delRate.trim() === ""}
                    onCheckedChange={(checked) => {
                      setDelInclusive(checked);
                      onDirty(true);
                    }}
                  />
                </label>
              </div>
            </div>

            <p className="rounded-lg border bg-muted/30 p-3 text-xs text-muted-foreground">
              Changes invalidate open billing previews and require a fresh bill
              review before settlement. Verify statutory GST rules before
              commercial use.
            </p>
            {taxError && (
              <p role="alert" className="text-sm text-destructive">
                {taxError}
              </p>
            )}
            <Button type="submit" disabled={disabledAll || taxBusy}>
              {taxBusy ? "Saving…" : "Save tax settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Invoice numbering &amp; bill rounding</CardTitle>
          <CardDescription>
            Prefix updates apply to future invoices only and never reset the
            financial-year counter or alter issued invoices.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(event) => void saveBilling(event)}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Invoice prefix (1–4 letters/digits)
                <Input
                  value={prefix}
                  maxLength={4}
                  disabled={disabledAll || billBusy}
                  onChange={(e) => {
                    setPrefix(e.target.value.toUpperCase());
                    setBillError("");
                    onDirty(true);
                  }}
                />
              </label>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                <p className="font-medium">Current numbering preview</p>
                <p className="mt-1 font-mono text-sm">
                  {state.invoicePreview.nextNumberPreview}
                </p>
                <p className="mt-1 text-muted-foreground">
                  FY {state.invoicePreview.financialYear}–
                  {String(state.invoicePreview.financialYear + 1).slice(-2)} ·
                  Preview only; concurrent checkouts may claim this number.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1 text-sm font-medium">
                Bill rounding mode
                <select
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={roundingMode}
                  disabled={disabledAll || billBusy}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (
                      next === "none" ||
                      next === "nearest" ||
                      next === "up" ||
                      next === "down"
                    ) {
                      setRoundingMode(next);
                      setBillError("");
                      onDirty(true);
                    }
                  }}
                >
                  <option value="none">No rounding</option>
                  <option value="nearest">
                    Round to nearest increment (half-up)
                  </option>
                  <option value="up">Always round up</option>
                  <option value="down">Always round down</option>
                </select>
              </label>

              <label className="grid gap-1 text-sm font-medium">
                Rounding increment (paise)
                <Input
                  inputMode="numeric"
                  value={roundingMode === "none" ? "" : roundingIncrement}
                  placeholder={
                    roundingMode === "none" ? "Disabled" : "100 for ₹1.00"
                  }
                  disabled={disabledAll || billBusy || roundingMode === "none"}
                  onChange={(e) => {
                    setRoundingIncrement(e.target.value);
                    setBillError("");
                    onDirty(true);
                  }}
                />
              </label>
            </div>
            {billError && (
              <p role="alert" className="text-sm text-destructive">
                {billError}
              </p>
            )}
            <Button type="submit" disabled={disabledAll || billBusy}>
              {billBusy ? "Saving…" : "Save billing settings"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ReceiptsForm({
  state,
  onDirty,
  onSaved,
}: {
  state: RestaurantSettingsState;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const s = state.settings;
  const disabledAll = !s;
  const [format, setFormat] = useState<PrintFormat>(
    s?.receiptDefaultFormat ?? "80mm",
  );
  const [header, setHeader] = useState(s?.receiptHeader ?? "");
  const [footer, setFooter] = useState(s?.receiptFooter ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!s) return;
    const parsed = receiptSettingsInput.safeParse({
      version: s.version,
      receiptDefaultFormat: format,
      receiptHeader: header,
      receiptFooter: footer,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "Check the receipt settings.";
      setError(msg);
      toast.error(msg, { id: "settings-receipts-error" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await workspaceRequest<RestaurantSettingsState>(
        "/api/settings/receipts",
        "PATCH",
        parsed.data,
      );
      onDirty(false);
      onSaved();
      toast.success("Receipt preferences saved.");
    } catch (err) {
      const msg = orderMessage(err);
      setError(msg);
      toast.error(msg, { id: "settings-receipts-error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.9fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Receipts &amp; printing preferences</CardTitle>
          <CardDescription>
            Presentation defaults for post-settlement printing and print
            preview. Changing these never alters financial invoice snapshots.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void save(event)} className="space-y-4">
            <label className="grid gap-1 text-sm font-medium">
              Default receipt paper size
              <select
                className="h-9 rounded-md border bg-background px-2 text-sm"
                value={format}
                disabled={disabledAll || busy}
                onChange={(e) => {
                  const next = printFormats.find(
                    (opt) => opt === e.target.value,
                  );
                  if (next) {
                    setFormat(next);
                    onDirty(true);
                  }
                }}
              >
                {printFormats.map((opt) => (
                  <option key={opt} value={opt}>
                    {printFormatLabels[opt]}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Receipt header (plain text)
              <textarea
                className="min-h-20 rounded-md border bg-background p-2 text-sm"
                maxLength={500}
                value={header}
                placeholder="Optional tagline or branch note"
                disabled={disabledAll || busy}
                onChange={(e) => {
                  setHeader(e.target.value);
                  onDirty(true);
                }}
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Receipt footer (plain text)
              <textarea
                className="min-h-20 rounded-md border bg-background p-2 text-sm"
                maxLength={500}
                value={footer}
                placeholder="Thank you for dining with us!"
                disabled={disabledAll || busy}
                onChange={(e) => {
                  setFooter(e.target.value);
                  onDirty(true);
                }}
              />
            </label>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" disabled={disabledAll || busy}>
              {busy ? "Saving…" : "Save receipt settings"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <ReceiptPreviewCard
        restaurantName={s?.restaurantName ?? "Sample Restaurant"}
        legalBusinessName={s?.legalBusinessName ?? null}
        address={s?.address ?? null}
        phone={s?.phone ?? null}
        email={s?.email ?? null}
        gstin={s?.gstin ?? null}
        taxMode={s?.billingTaxMode ?? "UNREGISTERED"}
        prefix={s?.invoicePrefix ?? "TH"}
        format={format}
        header={header}
        footer={footer}
      />
    </div>
  );
}

function PaymentsForm({
  state,
  onDirty,
  onSaved,
}: {
  state: RestaurantSettingsState;
  onDirty: (dirty: boolean) => void;
  onSaved: () => void;
}) {
  const s = state.settings;
  const disabledAll = !s;
  const [cash, setCash] = useState(s?.cashEnabled ?? true);
  const [upi, setUpi] = useState(s?.upiEnabled ?? true);
  const [card, setCard] = useState(s?.cardEnabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!s) return;
    const parsed = paymentSettingsInput.safeParse({
      version: s.version,
      cashEnabled: cash,
      upiEnabled: upi,
      cardEnabled: card,
    });
    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ??
        "At least one payment method must remain enabled.";
      setError(msg);
      toast.error(msg, { id: "settings-payments-error" });
      return;
    }
    setBusy(true);
    setError("");
    try {
      await workspaceRequest<RestaurantSettingsState>(
        "/api/settings/payments",
        "PATCH",
        parsed.data,
      );
      onDirty(false);
      onSaved();
      toast.success("Enabled payment methods updated.");
    } catch (err) {
      const msg = orderMessage(err);
      setError(msg);
      toast.error(msg, { id: "settings-payments-error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment methods</CardTitle>
        <CardDescription>
          Controls which manual payment methods appear in POS checkout and are
          accepted by settlement. Past payment records and reports remain intact
          when a method is disabled.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={(event) => void save(event)}
          className="max-w-lg space-y-4"
        >
          <div className="space-y-3">
            {[
              {
                label: "Cash",
                desc: "Cash tender with automatic change calculation.",
                checked: cash,
                set: setCash,
              },
              {
                label: "UPI",
                desc: "Manual UPI recording with optional transaction reference.",
                checked: upi,
                set: setUpi,
              },
              {
                label: "Card",
                desc: "Manual debit/credit card recording with optional reference.",
                checked: card,
                set: setCard,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 rounded-lg border p-3"
              >
                <div>
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-xs text-muted-foreground">{item.desc}</p>
                </div>
                <Switch
                  aria-label={"Enable " + item.label}
                  checked={item.checked}
                  disabled={disabledAll || busy}
                  onCheckedChange={(checked) => {
                    item.set(checked);
                    setError("");
                    onDirty(true);
                  }}
                />
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" disabled={disabledAll || busy}>
            {busy ? "Saving…" : "Save payment methods"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function SettingsWorkspace({
  currentAdminId,
}: {
  currentAdminId: string;
}) {
  const [section, setSection] = useState<SectionId>("general");
  const [dirty, setDirty] = useState(false);
  const query = useSettingsState();
  const invalidate = useInvalidateSettings();

  useWorkspaceGuard((_destination, proceed) => {
    if (!dirty) return true;
    toast.warning("You have unsaved settings changes.", {
      id: "settings-unsaved-nav",
      description: "Save this section first, or discard your edits to leave.",
      action: {
        label: "Discard & leave",
        onClick: () => {
          setDirty(false);
          proceed?.();
        },
      },
      cancel: { label: "Stay", onClick: () => {} },
    });
    return false;
  });

  function switchSection(next: SectionId) {
    if (next === section) return;
    if (dirty) {
      toast.warning("Unsaved changes in this settings section.", {
        id: "settings-unsaved-section",
        description:
          "Save your changes or discard them before switching sections.",
        action: {
          label: "Discard & switch",
          onClick: () => {
            setDirty(false);
            setSection(next);
          },
        },
        cancel: { label: "Stay", onClick: () => {} },
      });
      return;
    }
    setDirty(false);
    setSection(next);
  }

  const state = query.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Settings
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure restaurant identity, GST treatment, invoice numbering,
            receipts, payment methods, and staff access.
          </p>
        </div>
        {state?.settings && (
          <Badge variant="outline">Config v{state.settings.version}</Badge>
        )}
      </header>

      {state && !state.configured && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-warning/40 bg-card p-4 text-sm"
        >
          <AlertTriangle
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Initial restaurant setup required</p>
            <p className="text-muted-foreground">
              Save your <strong>General</strong> restaurant profile first to
              initialize <code>restaurant_settings</code> before configuring Tax
              &amp; Billing, Receipts, or Payments.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="space-y-1">
          {sections.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              type="button"
              variant={section === id ? "secondary" : "ghost"}
              className="w-full justify-start"
              aria-current={section === id ? "page" : undefined}
              onClick={() => switchSection(id)}
            >
              <Icon aria-hidden="true" /> {label}
            </Button>
          ))}
        </nav>

        <div className="min-w-0">
          {query.isPending &&
          (section === "general" ||
            section === "tax-billing" ||
            section === "receipts" ||
            section === "payments") ? (
            <Skeleton className="h-72 w-full rounded-xl" />
          ) : query.isError &&
            (section === "general" ||
              section === "tax-billing" ||
              section === "receipts" ||
              section === "payments") ? (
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
              {section === "general" && state && (
                <GeneralForm
                  key={"gen-" + (state.settings?.version ?? "init")}
                  state={state}
                  onDirty={setDirty}
                  onSaved={() => invalidate()}
                />
              )}
              {section === "tax-billing" && state && (
                <TaxAndBillingForms
                  key={"tax-" + (state.settings?.version ?? "init")}
                  state={state}
                  onDirty={setDirty}
                  onSaved={(taxChanged) => invalidate({ taxChanged })}
                />
              )}
              {section === "receipts" && state && (
                <ReceiptsForm
                  key={"rcp-" + (state.settings?.version ?? "init")}
                  state={state}
                  onDirty={setDirty}
                  onSaved={() => invalidate()}
                />
              )}
              {section === "payments" && state && (
                <PaymentsForm
                  key={"pay-" + (state.settings?.version ?? "init")}
                  state={state}
                  onDirty={setDirty}
                  onSaved={() => invalidate()}
                />
              )}
              {section === "staff" && (
                <StaffSection currentAdminId={currentAdminId} />
              )}
              {section === "account" && <AccountView embedded />}
              {section === "audit" && <AuditSection />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
