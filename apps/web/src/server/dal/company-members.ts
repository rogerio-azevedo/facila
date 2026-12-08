import "server-only";

import type { CompanyRole } from "@facila/shared";
import { and, count, eq, or } from "drizzle-orm";

import type { CompanyMemberInput } from "@/schemas/company-members";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { companyMembers, users } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyMemberWithUser = {
  id: string;
  companyId: string;
  userId: string;
  role: CompanyRole;
  phone: string | null;
  hourlyCost: string | null;
  isActiveFieldTech: boolean;
  createdAt: Date;
  userName: string | null;
  userEmail: string;
  userImage: string | null;
};

export type TechnicianOption = {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: CompanyRole;
};

export async function addMember(input: CompanyMemberInput, tx?: DbTransaction) {
  const [member] = await dbOrTx(tx)
    .insert(companyMembers)
    .values({
      companyId: input.companyId,
      userId: input.userId,
      role: input.role,
      phone: input.phone ?? null,
      hourlyCost:
        input.hourlyCost !== undefined && input.hourlyCost !== null
          ? input.hourlyCost.toFixed(2)
          : null,
      isActiveFieldTech: input.isActiveFieldTech ?? input.role === "technician",
    })
    .returning();

  return member!;
}

export async function getMemberById(id: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findFirst({
    where: eq(companyMembers.id, id),
  });
}

export async function getMembership(userId: string, companyId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findFirst({
    where: and(eq(companyMembers.userId, userId), eq(companyMembers.companyId, companyId)),
  });
}

export async function listMembershipsByUserId(userId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findMany({
    where: eq(companyMembers.userId, userId),
  });
}

export async function listMembersWithUsers(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyMemberWithUser[]> {
  const rows = await dbOrTx(tx)
    .select({
      id: companyMembers.id,
      companyId: companyMembers.companyId,
      userId: companyMembers.userId,
      role: companyMembers.role,
      phone: companyMembers.phone,
      hourlyCost: companyMembers.hourlyCost,
      isActiveFieldTech: companyMembers.isActiveFieldTech,
      createdAt: companyMembers.createdAt,
      userName: users.name,
      userEmail: users.email,
      userImage: users.image,
    })
    .from(companyMembers)
    .innerJoin(users, eq(companyMembers.userId, users.id))
    .where(eq(companyMembers.companyId, companyId))
    .orderBy(companyMembers.createdAt);

  return rows;
}

export async function listCompanyTechnicianOptions(
  tx?: DbTransaction,
): Promise<TechnicianOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-members:read")) {
    throw new ForbiddenError();
  }

  const rows = await dbOrTx(tx)
    .select({
      memberId: companyMembers.id,
      userId: companyMembers.userId,
      name: users.name,
      email: users.email,
      phone: companyMembers.phone,
      role: companyMembers.role,
    })
    .from(companyMembers)
    .innerJoin(users, eq(companyMembers.userId, users.id))
    .where(
      and(
        eq(companyMembers.companyId, ctx.companyId),
        or(
          eq(companyMembers.role, "technician"),
          eq(companyMembers.isActiveFieldTech, true),
        ),
      ),
    )
    .orderBy(users.name);

  return rows.map((row) => ({
    memberId: row.memberId,
    userId: row.userId,
    name: row.name?.trim() || row.email,
    email: row.email,
    phone: row.phone,
    role: row.role,
  }));
}

export async function countAdminsInCompany(
  companyId: string,
  tx?: DbTransaction,
): Promise<number> {
  const [result] = await dbOrTx(tx)
    .select({ total: count() })
    .from(companyMembers)
    .where(and(eq(companyMembers.companyId, companyId), eq(companyMembers.role, "admin")));

  return result?.total ?? 0;
}

export async function updateMemberRole(
  id: string,
  role: CompanyRole,
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(companyMembers)
    .set({
      role,
      ...(role === "technician" ? { isActiveFieldTech: true } : {}),
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function updateMemberOperationalProfile(
  id: string,
  input: {
    phone?: string | null;
    hourlyCost?: string | null;
    isActiveFieldTech?: boolean;
  },
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(companyMembers)
    .set({
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.hourlyCost !== undefined ? { hourlyCost: input.hourlyCost } : {}),
      ...(input.isActiveFieldTech !== undefined
        ? { isActiveFieldTech: input.isActiveFieldTech }
        : {}),
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function deleteMember(id: string, tx?: DbTransaction) {
  const [deleted] = await dbOrTx(tx)
    .delete(companyMembers)
    .where(eq(companyMembers.id, id))
    .returning();

  return deleted;
}

export async function countMembersByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      companyId: companyMembers.companyId,
      total: count(),
    })
    .from(companyMembers)
    .groupBy(companyMembers.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countMembersForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(companyMembers)
    .where(eq(companyMembers.companyId, companyId));

  return Number(row?.total ?? 0);
}
