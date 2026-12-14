import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { auditLogs, profiles, restaurantSettings } from "@/db/schema";
import { getDb } from "@/drizzle/db";
import { ApiError } from "@/lib/api/http";
import { getAdminAuthEnv } from "@/lib/env/server";
import type {
  AccountProfile,
  ChangePasswordInput,
  CreateStaffInput,
  StaffListResponse,
  StaffMemberRow,
  UpdateAccountInput,
  UpdateStaffInput,
} from "@/lib/settings/model";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
const readOnlyTx = {
  isolationLevel: "repeatable read",
  accessMode: "read only",
} as const;

async function readStaffRow(
  tx: Tx,
  id: string,
): Promise<StaffMemberRow | null> {
  const rows = await tx.execute<{
    id: string;
    full_name: string;
    email: string | null;
    role: "ADMIN" | "CASHIER";
    is_active: boolean;
    created_at: Date | string;
    updated_at: Date | string;
  }>(sql`
    select p.id, p.full_name, u.email, p.role::text as role, p.is_active, p.created_at, p.updated_at
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.id = ${id}
  `);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email ?? "",
    role: row.role,
    isActive: row.is_active,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function listStaff(input: {
  search: string;
  status: "all" | "active" | "inactive";
  role: "all" | "ADMIN" | "CASHIER";
}): Promise<StaffListResponse> {
  return getDb().transaction(async (tx) => {
    const [setting] = await tx
      .select({ timezone: restaurantSettings.timezone })
      .from(restaurantSettings)
      .where(eq(restaurantSettings.id, 1));
    const timezone = setting?.timezone ?? "Asia/Kolkata";
    const search = input.search
      ? "%" + input.search.replace(/[\\%_]/g, "\\$&") + "%"
      : null;

    const rows = await tx.execute<{
      id: string;
      full_name: string;
      email: string | null;
      role: "ADMIN" | "CASHIER";
      is_active: boolean;
      created_at: Date | string;
      updated_at: Date | string;
    }>(sql`
      select p.id, p.full_name, u.email, p.role::text as role, p.is_active, p.created_at, p.updated_at
      from public.profiles p
      join auth.users u on u.id = p.id
      where (${search}::text is null or p.full_name ilike ${search} or u.email ilike ${search})
        and (${input.status}::text = 'all' or (${input.status}::text = 'active' and p.is_active) or (${input.status}::text = 'inactive' and not p.is_active))
        and (${input.role}::text = 'all' or p.role::text = ${input.role})
      order by p.is_active desc, p.role asc, lower(p.full_name) asc, p.id asc
    `);

    const [adminCount] = await tx.execute<{ total: string }>(sql`
      select count(*)::bigint as total from public.profiles where role = 'ADMIN' and is_active = true
    `);

    return {
      rows: rows.map((row) => ({
        id: row.id,
        fullName: row.full_name,
        email: row.email ?? "",
        role: row.role,
        isActive: row.is_active,
        createdAt: new Date(row.created_at).toISOString(),
        updatedAt: new Date(row.updated_at).toISOString(),
      })),
      provisioningConfigured: Boolean(getAdminAuthEnv()),
      activeAdminCount: Number(adminCount?.total ?? 0),
      timezone,
    };
  }, readOnlyTx);
}

async function lockActiveAdmins(tx: Tx, actorId: string) {
  const admins = await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.role, "ADMIN"), eq(profiles.isActive, true)))
    .orderBy(asc(profiles.id))
    .for("update");
  const ids = admins.map((row) => row.id);
  if (!ids.includes(actorId)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Your account no longer has Admin access.",
    );
  }
  return ids;
}

export async function createStaffMember(
  actorId: string,
  input: CreateStaffInput,
): Promise<StaffMemberRow> {
  const admin = createAdminClient();
  const [existing] = await getDb().execute<{ id: string }>(sql`
    select id from auth.users where lower(email) = lower(${input.email}) limit 1
  `);
  if (existing) {
    throw new ApiError(
      409,
      "DUPLICATE_EMAIL",
      "An account with this email address already exists.",
    );
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.fullName },
  });

  if (error || !data.user) {
    const duplicate =
      error?.message?.toLowerCase().includes("already") ||
      error?.status === 422;
    if (duplicate) {
      throw new ApiError(
        409,
        "DUPLICATE_EMAIL",
        "An account with this email address already exists.",
      );
    }
    throw new ApiError(
      502,
      "PROVISIONING_FAILED",
      "Could not create the staff authentication account. Try again.",
    );
  }

  const createdUserId = data.user.id;
  try {
    return await getDb().transaction(async (tx) => {
      await lockActiveAdmins(tx, actorId);
      await tx.insert(profiles).values({
        id: createdUserId,
        fullName: input.fullName,
        role: input.role,
        isActive: true,
      });
      await tx.insert(auditLogs).values({
        actorUserId: actorId,
        action: "STAFF_CREATED",
        entityType: "profile",
        entityId: createdUserId,
        metadata: {
          fullName: input.fullName,
          role: input.role,
          email: input.email,
        },
      });
      const row = await readStaffRow(tx, createdUserId);
      if (!row) throw new Error("Created staff profile could not be loaded.");
      return row;
    });
  } catch (err) {
    try {
      const { error } = await admin.auth.admin.deleteUser(createdUserId);
      if (error) throw error;
    } catch (cleanupErr) {
      console.error("ThaliOS staff provisioning compensation failed", {
        userId: createdUserId,
        type: cleanupErr instanceof Error ? cleanupErr.name : typeof cleanupErr,
      });
    }
    throw err;
  }
}

export function updateStaffMember(
  actorId: string,
  targetId: string,
  input: UpdateStaffInput,
): Promise<StaffMemberRow> {
  return getDb().transaction(async (tx) => {
    const activeAdminIds = await lockActiveAdmins(tx, actorId);
    const [target] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, targetId))
      .for("update");
    if (!target)
      throw new ApiError(
        404,
        "STAFF_NOT_FOUND",
        "Staff account was not found.",
      );

    if (actorId === targetId && input.role !== target.role) {
      throw new ApiError(
        409,
        "SELF_MODIFICATION_BLOCKED",
        "Ask another active Admin to change your role.",
      );
    }
    if (target.role === "ADMIN" && target.isActive && input.role !== "ADMIN") {
      const remainingAdmins = activeAdminIds.filter((id) => id !== targetId);
      if (remainingAdmins.length === 0) {
        throw new ApiError(
          409,
          "LAST_ADMIN_LOCKOUT",
          "At least one active Admin account must remain.",
        );
      }
    }

    const nameChanged = target.fullName !== input.fullName;
    const roleChanged = target.role !== input.role;
    if (!nameChanged && !roleChanged) {
      const existing = await readStaffRow(tx, targetId);
      if (!existing)
        throw new ApiError(
          404,
          "STAFF_NOT_FOUND",
          "Staff account was not found.",
        );
      return existing;
    }

    await tx
      .update(profiles)
      .set({
        fullName: input.fullName,
        role: input.role,
      })
      .where(eq(profiles.id, targetId));

    const entries: Array<typeof auditLogs.$inferInsert> = [];
    if (nameChanged) {
      entries.push({
        actorUserId: actorId,
        action: "STAFF_PROFILE_UPDATED",
        entityType: "profile",
        entityId: targetId,
        metadata: { before: target.fullName, after: input.fullName },
      });
    }
    if (roleChanged) {
      entries.push({
        actorUserId: actorId,
        action: "STAFF_ROLE_UPDATED",
        entityType: "profile",
        entityId: targetId,
        metadata: { before: target.role, after: input.role },
      });
    }
    await tx.insert(auditLogs).values(entries);

    const updated = await readStaffRow(tx, targetId);
    if (!updated)
      throw new ApiError(
        404,
        "STAFF_NOT_FOUND",
        "Staff account was not found.",
      );
    return updated;
  });
}

export async function setStaffStatus(
  actorId: string,
  targetId: string,
  isActive: boolean,
): Promise<StaffMemberRow> {
  return getDb().transaction(async (tx) => {
    const activeAdminIds = await lockActiveAdmins(tx, actorId);
    const [target] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, targetId))
      .for("update");
    if (!target)
      throw new ApiError(
        404,
        "STAFF_NOT_FOUND",
        "Staff account was not found.",
      );

    if (actorId === targetId && !isActive) {
      throw new ApiError(
        409,
        "SELF_MODIFICATION_BLOCKED",
        "You cannot deactivate your own account.",
      );
    }
    if (target.role === "ADMIN" && target.isActive && !isActive) {
      const remainingAdmins = activeAdminIds.filter((id) => id !== targetId);
      if (remainingAdmins.length === 0) {
        throw new ApiError(
          409,
          "LAST_ADMIN_LOCKOUT",
          "At least one active Admin account must remain.",
        );
      }
    }

    if (!isActive || target.isActive !== isActive) {
      // Auth sessions own their refresh tokens through a cascading foreign key.
      await tx.execute(
        sql`delete from auth.sessions where user_id = ${targetId}`,
      );
    }
    if (target.isActive !== isActive) {
      await tx
        .update(profiles)
        .set({ isActive })
        .where(eq(profiles.id, targetId));
      await tx.insert(auditLogs).values({
        actorUserId: actorId,
        action: isActive ? "STAFF_ACTIVATED" : "STAFF_DEACTIVATED",
        entityType: "profile",
        entityId: targetId,
        metadata: { fullName: target.fullName, role: target.role, isActive },
      });
    }

    const row = await readStaffRow(tx, targetId);
    if (!row)
      throw new ApiError(
        404,
        "STAFF_NOT_FOUND",
        "Staff account was not found.",
      );
    return row;
  });
}

export function getOwnAccount(actorId: string): Promise<AccountProfile> {
  return getDb().transaction(async (tx) => {
    const row = await readStaffRow(tx, actorId);
    if (!row)
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        "Your staff profile was not found.",
      );
    return {
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      role: row.role,
      createdAt: row.createdAt,
    };
  }, readOnlyTx);
}

export function updateOwnAccount(
  actorId: string,
  input: UpdateAccountInput,
): Promise<AccountProfile> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(profiles)
      .where(eq(profiles.id, actorId))
      .for("update");
    if (!current)
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        "Your staff profile was not found.",
      );
    if (current.fullName !== input.fullName) {
      await tx
        .update(profiles)
        .set({ fullName: input.fullName })
        .where(eq(profiles.id, actorId));
      await tx.insert(auditLogs).values({
        actorUserId: actorId,
        action: "ACCOUNT_PROFILE_UPDATED",
        entityType: "profile",
        entityId: actorId,
        metadata: { before: current.fullName, after: input.fullName },
      });
    }
    const row = await readStaffRow(tx, actorId);
    if (!row)
      throw new ApiError(
        404,
        "ACCOUNT_NOT_FOUND",
        "Your staff profile was not found.",
      );
    return {
      id: row.id,
      fullName: row.fullName,
      email: row.email,
      role: row.role,
      createdAt: row.createdAt,
    };
  });
}

export async function changeOwnPassword(
  actorId: string,
  input: ChangePasswordInput,
): Promise<{ updated: true }> {
  const account = await getOwnAccount(actorId);
  if (!account.email) {
    throw new ApiError(
      400,
      "EMAIL_MISSING",
      "Your account has no email address for password verification.",
    );
  }

  const supabase = await createClient();
  const verify = await supabase.auth.signInWithPassword({
    email: account.email,
    password: input.currentPassword,
  });
  if (verify.error) {
    if (verify.error.status === 429) {
      throw new ApiError(
        429,
        "RATE_LIMITED",
        "Too many password verification attempts. Wait a moment and try again.",
      );
    }
    throw new ApiError(
      400,
      "INVALID_CURRENT_PASSWORD",
      "Your current password is incorrect.",
    );
  }

  const update = await supabase.auth.updateUser({
    password: input.newPassword,
  });
  if (update.error) {
    throw new ApiError(
      400,
      "PASSWORD_UPDATE_FAILED",
      update.error.message || "Could not update your password.",
    );
  }

  await getDb().insert(auditLogs).values({
    actorUserId: actorId,
    action: "ACCOUNT_PASSWORD_CHANGED",
    entityType: "profile",
    entityId: actorId,
    metadata: {},
  });

  return { updated: true };
}
