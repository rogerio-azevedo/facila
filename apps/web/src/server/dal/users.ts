import "server-only";

import type { CompanyRole } from "@facila/shared";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";

import type { UserInput } from "@/schemas/users";
import { listActiveMembershipsByUserId } from "@/server/dal/company-members";
import { db, type DbTransaction } from "@/server/db";
import { users } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export function isSuperAdminEmail(email: string) {
  const configured = process.env.SUPER_ADMIN_EMAIL?.toLowerCase();
  return configured ? email.toLowerCase() === configured : false;
}

export function getHomePathForCompanyRole(role: CompanyRole | "super_admin" | null): string {
  if (role === "technician") return "/field";
  if (role === "sales") return "/crm";
  return "/dashboard";
}

export async function findUserByEmail(email: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.users.findFirst({
    where: eq(users.email, email.trim().toLowerCase()),
  });
}

export async function createUser(
  input: UserInput & {
    platformRole?: "user" | "super_admin";
    lastActiveCompanyId?: string | null;
  },
  tx?: DbTransaction,
) {
  const passwordHash = await bcrypt.hash(input.password, 12);

  const [user] = await dbOrTx(tx)
    .insert(users)
    .values({
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      passwordHash,
      platformRole: input.platformRole ?? "user",
      lastActiveCompanyId: input.lastActiveCompanyId ?? null,
    })
    .returning();

  return user!;
}

export async function getPostLoginRedirect(email: string): Promise<string> {
  if (isSuperAdminEmail(email)) {
    return "/platform/companies";
  }

  const user = await findUserByEmail(email);
  if (!user) {
    return "/dashboard";
  }

  if (user.platformRole === "super_admin") {
    return "/platform/companies";
  }

  const activeMemberships = await listActiveMembershipsByUserId(user.id);
  if (activeMemberships.length === 0) {
    return "/select-company";
  }

  const active =
    (user.lastActiveCompanyId
      ? activeMemberships.find((m) => m.companyId === user.lastActiveCompanyId)
      : undefined) ?? activeMemberships[0]!;

  return getHomePathForCompanyRole(active.role);
}

export async function registerSuperAdmin(input: UserInput) {
  const existing = await findUserByEmail(input.email);

  if (existing) {
    throw new Error("unique");
  }

  const user = await createUser({
    ...input,
    platformRole: "super_admin",
  });

  return { user };
}

export async function getUserById(id: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.users.findFirst({
    where: eq(users.id, id),
  });
}

export async function updateUserLastActiveCompanyInternal(
  userId: string,
  companyId: string | null,
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(users)
    .set({ lastActiveCompanyId: companyId })
    .where(eq(users.id, userId))
    .returning();
  return updated;
}

export async function updateUserOwnNameInternal(
  userId: string,
  name: string,
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(users)
    .set({ name: name.trim() })
    .where(eq(users.id, userId))
    .returning();
  return updated;
}

/**
 * Atualiza o hash de senha da identidade global e incrementa `token_version`
 * para invalidar imediatamente todas as sessões Web JWT anteriores.
 */
export async function updateUserPasswordAndBumpVersionInternal(
  userId: string,
  passwordHash: string,
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(users)
    .set({
      passwordHash,
      tokenVersion: sql`${users.tokenVersion} + 1`,
    })
    .where(eq(users.id, userId))
    .returning();
  return updated;
}
