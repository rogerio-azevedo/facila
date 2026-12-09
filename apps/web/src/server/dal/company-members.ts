import "server-only";

import type { CompanyRole } from "@facila/shared";
import { and, count, eq, ne, or, sql } from "drizzle-orm";

import type { CompanyMemberInput } from "@/schemas/company-members";
import {
  ForbiddenError,
  requireAuthContext,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import {
  companies,
  companyMembers,
  users,
  type CompanyMemberStatus,
} from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyMemberWithUser = {
  id: string;
  companyId: string;
  userId: string;
  role: CompanyRole;
  status: CompanyMemberStatus;
  suspendedAt: Date | null;
  suspendedReason: string | null;
  reactivatedAt: Date | null;
  phone: string | null;
  /** Preenchido apenas para perfis com `company-members:manage`; sempre `null` para leitores mínimos. */
  hourlyCost: string | null;
  isActiveFieldTech: boolean;
  createdAt: Date;
  userName: string | null;
  userEmail: string;
  userImage: string | null;
};

/**
 * DTO enxuto para seletores internos (responsável no CRM, filtro de vendedores) —
 * somente membros ATIVOS, sem e-mail, sem telefone e sem custo/hora.
 */
export type CompanyDirectoryOption = {
  userId: string;
  name: string;
  role: CompanyRole;
  status: CompanyMemberStatus;
  isActiveFieldTech: boolean;
};

export type TechnicianOption = {
  memberId: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: CompanyRole;
};

export type ActiveUserCompanyMembership = {
  memberId: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  role: CompanyRole;
  status: CompanyMemberStatus;
};

export async function addMember(input: CompanyMemberInput, tx?: DbTransaction) {
  const [member] = await dbOrTx(tx)
    .insert(companyMembers)
    .values({
      companyId: input.companyId,
      userId: input.userId,
      role: input.role,
      status: "active",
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

export async function lockMemberByIdForUpdate(id: string, tx: DbTransaction) {
  const [row] = await tx
    .select()
    .from(companyMembers)
    .where(eq(companyMembers.id, id))
    .for("update")
    .limit(1);
  return row;
}

/**
 * Serializa mutações administrativas (papel, suspensão, remoção) dentro de uma empresa
 * para garantir proteção transacional do último administrador ativo sob concorrência.
 */
export async function lockCompanyForMemberMutation(companyId: string, tx: DbTransaction) {
  await tx
    .select({ id: companies.id })
    .from(companies)
    .where(eq(companies.id, companyId))
    .for("update");
}

export async function getMembership(userId: string, companyId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findFirst({
    where: and(eq(companyMembers.userId, userId), eq(companyMembers.companyId, companyId)),
  });
}

export async function getActiveMembership(userId: string, companyId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findFirst({
    where: and(
      eq(companyMembers.userId, userId),
      eq(companyMembers.companyId, companyId),
      eq(companyMembers.status, "active"),
    ),
  });
}

export async function listMembershipsByUserId(userId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findMany({
    where: eq(companyMembers.userId, userId),
  });
}

export async function listActiveMembershipsByUserId(userId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companyMembers.findMany({
    where: and(eq(companyMembers.userId, userId), eq(companyMembers.status, "active")),
  });
}

export async function listActiveMembershipsWithCompaniesByUserId(
  userId: string,
  tx?: DbTransaction,
): Promise<ActiveUserCompanyMembership[]> {
  const rows = await dbOrTx(tx)
    .select({
      memberId: companyMembers.id,
      companyId: companyMembers.companyId,
      companyName: companies.name,
      companySlug: companies.slug,
      role: companyMembers.role,
      status: companyMembers.status,
    })
    .from(companyMembers)
    .innerJoin(companies, eq(companyMembers.companyId, companies.id))
    .where(and(eq(companyMembers.userId, userId), eq(companyMembers.status, "active")))
    .orderBy(companies.name);

  return rows;
}

export async function countUserMembershipsInternal(userId: string, tx?: DbTransaction): Promise<number> {
  const [row] = await dbOrTx(tx)
    .select({ total: count() })
    .from(companyMembers)
    .where(eq(companyMembers.userId, userId));
  return Number(row?.total ?? 0);
}

/**
 * Diretório enxuto de membros ATIVOS para seletores internos (CRM/OS).
 * Não expõe e-mail, telefone nem `hourlyCost`.
 */
export async function listCompanyDirectoryOptions(
  companyId?: string,
  options: { includeSuspended?: boolean } = {},
  tx?: DbTransaction,
): Promise<CompanyDirectoryOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-members:directory")) {
    throw new ForbiddenError();
  }
  const targetCompanyId = companyId ?? ctx.companyId;
  if (targetCompanyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  const conditions = [eq(companyMembers.companyId, targetCompanyId)];
  if (!options.includeSuspended) {
    conditions.push(eq(companyMembers.status, "active"));
  }

  const rows = await dbOrTx(tx)
    .select({
      userId: companyMembers.userId,
      userName: users.name,
      userEmail: users.email,
      role: companyMembers.role,
      status: companyMembers.status,
      isActiveFieldTech: companyMembers.isActiveFieldTech,
    })
    .from(companyMembers)
    .innerJoin(users, eq(companyMembers.userId, users.id))
    .where(and(...conditions))
    .orderBy(users.name);

  return rows.map((row) => ({
    userId: row.userId,
    name: row.userName?.trim() || row.userEmail.split("@")[0] || "Usuário",
    role: row.role,
    status: row.status,
    isActiveFieldTech: row.isActiveFieldTech,
  }));
}

/**
 * Lista membros da empresa com controle de permissão e minimização de DTO:
 * - Exige `company-members:read` no escopo da empresa (ou super_admin de plataforma).
 * - `hourlyCost` só é selecionado/exposto quando o ator tem `company-members:manage`.
 */
export async function listMembersWithUsers(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyMemberWithUser[]> {
  const ctx = await requireAuthContext();
  if (ctx.kind === "company" && ctx.companyId !== companyId) {
    throw new ForbiddenError();
  }
  if (!can(ctx, "company-members:read")) {
    throw new ForbiddenError();
  }

  const includeCompensation = can(ctx, "company-members:manage");
  return listMembersWithUsersInternal(companyId, { includeCompensation }, tx);
}

/**
 * Uso interno server-only (ex.: cálculo de margem de mão de obra em analytics de OS).
 */
export async function listMembersWithCompensationInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyMemberWithUser[]> {
  return listMembersWithUsersInternal(companyId, { includeCompensation: true }, tx);
}

async function listMembersWithUsersInternal(
  companyId: string,
  options: { includeCompensation: boolean },
  tx?: DbTransaction,
): Promise<CompanyMemberWithUser[]> {
  const rows = await dbOrTx(tx)
    .select({
      id: companyMembers.id,
      companyId: companyMembers.companyId,
      userId: companyMembers.userId,
      role: companyMembers.role,
      status: companyMembers.status,
      suspendedAt: companyMembers.suspendedAt,
      suspendedReason: companyMembers.suspendedReason,
      reactivatedAt: companyMembers.reactivatedAt,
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

  return rows.map((row) => ({
    ...row,
    hourlyCost: options.includeCompensation ? row.hourlyCost : null,
  }));
}

export async function listCompanyTechnicianOptions(
  tx?: DbTransaction,
): Promise<TechnicianOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-members:directory") && !can(ctx, "company-members:read")) {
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
        eq(companyMembers.status, "active"),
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

export async function countActiveAdminsInCompany(
  companyId: string,
  tx?: DbTransaction,
  excludeMemberId?: string,
): Promise<number> {
  const conditions = [
    eq(companyMembers.companyId, companyId),
    eq(companyMembers.role, "admin"),
    eq(companyMembers.status, "active"),
  ];
  if (excludeMemberId) {
    conditions.push(ne(companyMembers.id, excludeMemberId));
  }

  const [result] = await dbOrTx(tx)
    .select({ total: count() })
    .from(companyMembers)
    .where(and(...conditions));

  return Number(result?.total ?? 0);
}

export async function updateMemberRoleInternal(
  id: string,
  role: CompanyRole,
  tx?: DbTransaction,
) {
  const [updated] = await dbOrTx(tx)
    .update(companyMembers)
    .set({
      role,
      ...(role === "technician" ? { isActiveFieldTech: true } : {}),
      accessVersion: sql`${companyMembers.accessVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function updateMemberOperationalProfileInternal(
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
      updatedAt: new Date(),
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function suspendMemberInternal(
  id: string,
  actorUserId: string,
  reason: string | null,
  tx?: DbTransaction,
) {
  const now = new Date();
  const [updated] = await dbOrTx(tx)
    .update(companyMembers)
    .set({
      status: "suspended",
      suspendedAt: now,
      suspendedByUserId: actorUserId,
      suspendedReason: reason,
      accessVersion: sql`${companyMembers.accessVersion} + 1`,
      updatedAt: now,
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function reactivateMemberInternal(id: string, tx?: DbTransaction) {
  const now = new Date();
  const [updated] = await dbOrTx(tx)
    .update(companyMembers)
    .set({
      status: "active",
      reactivatedAt: now,
      suspendedReason: null,
      accessVersion: sql`${companyMembers.accessVersion} + 1`,
      updatedAt: now,
    })
    .where(eq(companyMembers.id, id))
    .returning();

  return updated;
}

export async function deleteMemberInternal(id: string, tx?: DbTransaction) {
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
    .where(eq(companyMembers.status, "active"))
    .groupBy(companyMembers.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countMembersForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(companyMembers)
    .where(and(eq(companyMembers.companyId, companyId), eq(companyMembers.status, "active")));

  return Number(row?.total ?? 0);
}
