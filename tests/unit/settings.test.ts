import { describe, expect, it } from "vitest";
import { adminAuthEnvSchema, readEnv } from "../../lib/env/schema";
import {
  auditQuerySchema,
  billingSettingsInput,
  changePasswordInput,
  createStaffInput,
  generalSettingsInput,
  paymentSettingsInput,
  receiptSettingsInput,
  staffQuerySchema,
  taxSettingsInput,
  updateAccountInput,
  updateStaffInput,
  updateStaffStatusInput,
} from "../../lib/settings/model";

describe("restaurant settings validation", () => {
  it("validates general settings and normalizes optional blank fields to null", () => {
    const parsed = generalSettingsInput.parse({
      version: null,
      restaurantName: "  Thali Kitchen  ",
      legalBusinessName: "  ",
      address: " 42 MG Road ",
      phone: "+91 80 4000 1234",
      email: "",
    });
    expect(parsed).toEqual({
      version: null,
      restaurantName: "Thali Kitchen",
      legalBusinessName: null,
      address: "42 MG Road",
      phone: "+91 80 4000 1234",
      email: null,
    });
    expect(
      generalSettingsInput.safeParse({ ...parsed, restaurantName: "  " })
        .success,
    ).toBe(false);
    expect(
      generalSettingsInput.safeParse({ ...parsed, email: "bad-email" }).success,
    ).toBe(false);
    expect(
      generalSettingsInput.safeParse({ ...parsed, phone: "abc" }).success,
    ).toBe(false);
  });

  it("enforces GSTIN rules, explicit zero tax, and paired charge tax fields", () => {
    expect(
      taxSettingsInput.parse({
        version: 1,
        billingTaxMode: "INTRA_STATE",
        gstin: " 29abcde1234f1z5 ",
        defaultTaxRateBps: 0,
        defaultTaxInclusive: false,
        packagingTaxRateBps: 500,
        packagingTaxInclusive: false,
        deliveryTaxRateBps: null,
        deliveryTaxInclusive: null,
      }),
    ).toMatchObject({
      gstin: "29ABCDE1234F1Z5",
      defaultTaxRateBps: 0,
      defaultTaxInclusive: false,
    });

    expect(
      taxSettingsInput.safeParse({
        version: 1,
        billingTaxMode: "UNREGISTERED",
        gstin: "29ABCDE1234F1Z5",
        defaultTaxRateBps: null,
        defaultTaxInclusive: false,
        packagingTaxRateBps: null,
        packagingTaxInclusive: null,
        deliveryTaxRateBps: null,
        deliveryTaxInclusive: null,
      }).success,
    ).toBe(false);

    expect(
      taxSettingsInput.safeParse({
        version: 1,
        billingTaxMode: "INTER_STATE",
        gstin: null,
        defaultTaxRateBps: 500,
        defaultTaxInclusive: true,
        packagingTaxRateBps: null,
        packagingTaxInclusive: null,
        deliveryTaxRateBps: null,
        deliveryTaxInclusive: null,
      }).success,
    ).toBe(false);

    expect(
      taxSettingsInput.safeParse({
        version: 1,
        billingTaxMode: "UNREGISTERED",
        gstin: null,
        defaultTaxRateBps: null,
        defaultTaxInclusive: false,
        packagingTaxRateBps: 500,
        packagingTaxInclusive: null,
        deliveryTaxRateBps: null,
        deliveryTaxInclusive: null,
      }).success,
    ).toBe(false);
  });

  it("validates invoice prefix, rounding, receipt formats, and enabled payment methods", () => {
    expect(
      billingSettingsInput.parse({
        version: 1,
        invoicePrefix: " th ",
        roundingMode: "nearest",
        roundingIncrementPaise: 100,
      }),
    ).toMatchObject({
      invoicePrefix: "TH",
      roundingMode: "nearest",
      roundingIncrementPaise: 100,
    });
    expect(
      billingSettingsInput.safeParse({
        version: 1,
        invoicePrefix: "TOOLONG",
        roundingMode: "none",
        roundingIncrementPaise: null,
      }).success,
    ).toBe(false);
    expect(
      billingSettingsInput.safeParse({
        version: 1,
        invoicePrefix: "TH",
        roundingMode: "none",
        roundingIncrementPaise: 100,
      }).success,
    ).toBe(false);
    expect(
      billingSettingsInput.safeParse({
        version: 1,
        invoicePrefix: "TH",
        roundingMode: "up",
        roundingIncrementPaise: null,
      }).success,
    ).toBe(false);

    expect(
      receiptSettingsInput.parse({
        version: 1,
        receiptDefaultFormat: "a4",
        receiptHeader: "  ",
        receiptFooter: "Thank you!",
      }),
    ).toEqual({
      version: 1,
      receiptDefaultFormat: "a4",
      receiptHeader: null,
      receiptFooter: "Thank you!",
    });
    expect(
      receiptSettingsInput.safeParse({
        version: 1,
        receiptDefaultFormat: "letter",
        receiptHeader: null,
        receiptFooter: null,
      }).success,
    ).toBe(false);

    expect(
      paymentSettingsInput.safeParse({
        version: 1,
        cashEnabled: false,
        upiEnabled: false,
        cardEnabled: false,
      }).success,
    ).toBe(false);
    expect(
      paymentSettingsInput.safeParse({
        version: 1,
        cashEnabled: false,
        upiEnabled: true,
        cardEnabled: false,
      }).success,
    ).toBe(true);
  });
});

describe("staff, account, and admin env validation", () => {
  it("validates staff provisioning, role updates, personal account, and passwords", () => {
    expect(
      createStaffInput.parse({
        fullName: "  Asha Verma ",
        email: " ASHA@Example.com ",
        role: "CASHIER",
        password: "Password123!",
      }),
    ).toEqual({
      fullName: "Asha Verma",
      email: "asha@example.com",
      role: "CASHIER",
      password: "Password123!",
    });
    expect(
      createStaffInput.safeParse({
        fullName: "Asha",
        email: "asha@example.com",
        role: "OWNER",
        password: "Password123!",
      }).success,
    ).toBe(false);
    expect(
      createStaffInput.safeParse({
        fullName: "Asha",
        email: "asha@example.com",
        role: "CASHIER",
        password: "short",
      }).success,
    ).toBe(false);

    expect(
      updateStaffInput.safeParse({ fullName: "Asha", role: "ADMIN" }).success,
    ).toBe(true);
    expect(updateStaffStatusInput.safeParse({ isActive: false }).success).toBe(
      true,
    );
    expect(updateAccountInput.safeParse({ fullName: "  " }).success).toBe(
      false,
    );

    expect(
      changePasswordInput.safeParse({
        currentPassword: "OldPassword1!",
        newPassword: "NewPassword2!",
        confirmPassword: "Mismatch",
      }).success,
    ).toBe(false);
    expect(
      changePasswordInput.safeParse({
        currentPassword: "SamePassword1!",
        newPassword: "SamePassword1!",
        confirmPassword: "SamePassword1!",
      }).success,
    ).toBe(false);
    expect(
      changePasswordInput.safeParse({
        currentPassword: "OldPassword1!",
        newPassword: "NewPassword2!",
        confirmPassword: "NewPassword2!",
      }).success,
    ).toBe(true);

    expect(staffQuerySchema.parse({}).status).toBe("all");
    expect(auditQuerySchema.safeParse({ pageSize: "51" }).success).toBe(false);
  });

  it("validates server-only Supabase admin credentials without exposing secrets", () => {
    expect(() =>
      readEnv(adminAuthEnvSchema, {
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SECRET_KEY: "short",
      }),
    ).toThrow(/^Missing or invalid configuration for SUPABASE_SECRET_KEY\./);
  });
});
