import { z } from "zod";
import { paymentMethods, taxModes } from "../billing/model";
import { printFormats, type PrintFormat } from "../billing/print";
import { maxPaise, orderId } from "../orders/model";

export const staffRoles = ["ADMIN", "CASHIER"] as const;

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
const phoneField = optionalText(40).refine(
  (value) =>
    value === null ||
    (/^\+?[\d ().-]+$/.test(value) &&
      value.replace(/\D/g, "").length >= 5 &&
      value.replace(/\D/g, "").length <= 20),
  "Enter a valid phone number.",
);
const emailOptionalField = z.union([
  z.literal("").transform(() => null),
  z.null(),
  z.string().trim().email("Enter a valid email address.").max(320),
]);
const versionField = z.int().min(0).max(maxPaise);
const rateField = z.int().min(0).max(10_000);
const gstinRegex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{3}$/;

export const generalSettingsInput = z.strictObject({
  version: versionField.nullable(),
  restaurantName: z
    .string()
    .trim()
    .min(1, "Restaurant display name is required.")
    .max(150),
  legalBusinessName: optionalText(300),
  address: optionalText(1000),
  phone: phoneField,
  email: emailOptionalField,
});

export const taxSettingsInput = z
  .strictObject({
    version: versionField,
    billingTaxMode: z.enum(taxModes),
    gstin: optionalText(15).transform((value) =>
      value ? value.toUpperCase() : null,
    ),
    defaultTaxRateBps: rateField.nullable(),
    defaultTaxInclusive: z.boolean(),
    packagingTaxRateBps: rateField.nullable(),
    packagingTaxInclusive: z.boolean().nullable(),
    deliveryTaxRateBps: rateField.nullable(),
    deliveryTaxInclusive: z.boolean().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.gstin && !gstinRegex.test(value.gstin)) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: "Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5).",
      });
    }
    if (value.billingTaxMode === "UNREGISTERED" && value.gstin !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: "Clear GSTIN when tax mode is Unregistered.",
      });
    }
    if (value.billingTaxMode === "UNREGISTERED") {
      for (const field of [
        "defaultTaxRateBps",
        "packagingTaxRateBps",
        "deliveryTaxRateBps",
      ] as const) {
        if ((value[field] ?? 0) > 0) {
          ctx.addIssue({
            code: "custom",
            path: [field],
            message:
              "Use zero or leave the rate unset for unregistered billing.",
          });
        }
      }
    }
    if (value.billingTaxMode !== "UNREGISTERED" && !value.gstin) {
      ctx.addIssue({
        code: "custom",
        path: ["gstin"],
        message: "Enter a GSTIN for GST-registered billing.",
      });
    }
    if (
      (value.packagingTaxRateBps === null) !==
      (value.packagingTaxInclusive === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["packagingTaxRateBps"],
        message:
          "Set both packaging tax rate and inclusivity, or leave both unset.",
      });
    }
    if (
      (value.deliveryTaxRateBps === null) !==
      (value.deliveryTaxInclusive === null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["deliveryTaxRateBps"],
        message:
          "Set both delivery tax rate and inclusivity, or leave both unset.",
      });
    }
  });

export const billingSettingsInput = z
  .strictObject({
    version: versionField,
    invoicePrefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{1,4}$/, "Use 1 to 4 letters or numbers."),
    roundingMode: z.enum(["none", "nearest", "up", "down"]),
    roundingIncrementPaise: z.int().min(1).max(maxPaise).nullable(),
  })
  .superRefine((value, ctx) => {
    if (
      value.roundingMode === "none" &&
      value.roundingIncrementPaise !== null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingIncrementPaise"],
        message: "Rounding increment must be empty when rounding is disabled.",
      });
    }
    if (
      value.roundingMode !== "none" &&
      value.roundingIncrementPaise === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingIncrementPaise"],
        message: "Enter a rounding increment in paise (e.g. 100 for ₹1).",
      });
    }
  });

export const receiptSettingsInput = z.strictObject({
  version: versionField,
  receiptDefaultFormat: z.enum(printFormats),
  receiptHeader: optionalText(500),
  receiptFooter: optionalText(500),
});

export const paymentSettingsInput = z
  .strictObject({
    version: versionField,
    cashEnabled: z.boolean(),
    upiEnabled: z.boolean(),
    cardEnabled: z.boolean(),
  })
  .refine(
    (value) => value.cashEnabled || value.upiEnabled || value.cardEnabled,
    {
      message: "Keep at least one payment method enabled.",
      path: ["cashEnabled"],
    },
  );

export const createStaffInput = z.strictObject({
  fullName: z.string().trim().min(1, "Full name is required.").max(120),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Enter a valid email address.")
    .max(320),
  role: z.enum(staffRoles),
  password: z
    .string()
    .min(8, "Temporary password must be at least 8 characters.")
    .max(128),
});

export const updateStaffInput = z.strictObject({
  fullName: z.string().trim().min(1, "Full name is required.").max(120),
  role: z.enum(staffRoles),
});

export const updateStaffStatusInput = z.strictObject({
  isActive: z.boolean(),
});

export const updateAccountInput = z.strictObject({
  fullName: z.string().trim().min(1, "Full name is required.").max(120),
});

export const changePasswordInput = z
  .strictObject({
    currentPassword: z.string().min(1, "Enter your current password.").max(128),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128),
    confirmPassword: z.string().min(1, "Confirm your new password.").max(128),
  })
  .superRefine((value, ctx) => {
    if (value.newPassword !== value.confirmPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["confirmPassword"],
        message: "Passwords do not match.",
      });
    }
    if (value.newPassword === value.currentPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "New password must differ from your current password.",
      });
    }
  });

export const staffQuerySchema = z.strictObject({
  search: z.string().trim().max(120).default(""),
  status: z.enum(["all", "active", "inactive"]).default("all"),
  role: z.enum(["all", ...staffRoles]).default("all"),
});

export const auditQuerySchema = z.strictObject({
  action: z.string().trim().max(80).default(""),
  actorId: orderId.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});

export type GeneralSettingsInput = z.output<typeof generalSettingsInput>;
export type TaxSettingsInput = z.output<typeof taxSettingsInput>;
export type BillingSettingsInput = z.output<typeof billingSettingsInput>;
export type ReceiptSettingsInput = z.output<typeof receiptSettingsInput>;
export type PaymentSettingsInput = z.output<typeof paymentSettingsInput>;
export type CreateStaffInput = z.output<typeof createStaffInput>;
export type UpdateStaffInput = z.output<typeof updateStaffInput>;
export type UpdateStaffStatusInput = z.output<typeof updateStaffStatusInput>;
export type UpdateAccountInput = z.output<typeof updateAccountInput>;
export type ChangePasswordInput = z.output<typeof changePasswordInput>;

export type RestaurantSettingsState = {
  configured: boolean;
  hasOperationalTransactions: boolean;
  invoicePreview: {
    financialYear: number;
    prefix: string;
    nextNumberPreview: string;
  };
  settings: {
    version: number;
    restaurantName: string;
    legalBusinessName: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    currency: string;
    timezone: string;
    invoicePrefix: string;
    defaultTaxRateBps: number | null;
    defaultTaxInclusive: boolean;
    receiptPaperMm: number;
    receiptDefaultFormat: PrintFormat;
    receiptHeader: string | null;
    receiptFooter: string | null;
    roundingMode: "none" | "nearest" | "up" | "down";
    roundingIncrementPaise: number | null;
    billingTaxMode: (typeof taxModes)[number] | null;
    packagingTaxRateBps: number | null;
    packagingTaxInclusive: boolean | null;
    deliveryTaxRateBps: number | null;
    deliveryTaxInclusive: boolean | null;
    cashEnabled: boolean;
    upiEnabled: boolean;
    cardEnabled: boolean;
    enabledMethods: Array<(typeof paymentMethods)[number]>;
    updatedAt: string;
  } | null;
};

export type StaffMemberRow = {
  id: string;
  fullName: string;
  email: string;
  role: (typeof staffRoles)[number];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type StaffListResponse = {
  rows: StaffMemberRow[];
  provisioningConfigured: boolean;
  activeAdminCount: number;
  timezone: string;
};

export type AccountProfile = {
  id: string;
  fullName: string;
  email: string;
  role: (typeof staffRoles)[number];
  createdAt: string;
};

export type AuditLogEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type AuditLogResponse = {
  rows: AuditLogEntry[];
  page: number;
  pageSize: number;
  total: number;
  timezone: string;
};
