import "server-only";

import type { CompanyRole } from "@facila/shared";
import { and, count, desc, eq, gt, isNull, or, sql } from "drizzle-orm";

import { hashOpaqueToken } from "@/server/auth/tokens";
import {
  ForbiddenError,
  requireAuthContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { companyInvitations, users } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyInvitationRecord = typeof companyInvitations.$inferSelect;

export type CompanyInvitationDerivedStatus = "pending" | "accepted" | "revoked" | "expired";

/**
 * DTO mínimo de listagem de convites — NUNCA inclui `token` nem `tokenHash`.
 */
export type CompanyInvitationListItem = {
  id: string;
  companyId: string;
  email: string;
  role: CompanyRole;
  status: CompanyInvitationDerivedStatus;
  invitedByName: string | null;
  resentCount: number;
  lastSentAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export function deriveInvitationStatus(
  inv: { acceptedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  now = new Date(),
): CompanyInvitationDerivedStatus {
  if (inv.acceptedAt) return "accepted";
  if (inv.revokedAt) return "revoked";
  if (now > inv.expiresAt) return "expired";
  return "pending";
}

export type CreateInvitationInput = {
  companyId: string;
  email: string;
  role: CompanyRole;
  tokenHash: string;
  invitedByUserId: string;
  expiresAt: Date;
  resentCount?: number;
};

export async function createInvitationInternal(
  input: CreateInvitationInput,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord> {
  const now = new Date();
  const [invitation] = await dbOrTx(tx)
    .insert(companyInvitations)
    .values({
      companyId: input.companyId,
      email: input.email.trim().toLowerCase(),
      role: input.role,
      token: null,
      tokenHash: input.tokenHash,
      invitedByUserId: input.invitedByUserId,
      resentCount: input.resentCount ?? 0,
      lastSentAt: now,
      expiresAt: input.expiresAt,
    })
    .returning();

  return invitation!;
}

/**
 * Resolve convite pelo token opaco cru usando `token_hash` (SHA-256),
 * com fallback transitório para a coluna legada `token` em convites anteriores à 0026.
 */
export async function getInvitationByRawToken(
  rawToken: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const cleaned = rawToken.trim();
  if (!cleaned) return undefined;
  const tokenHash = hashOpaqueToken(cleaned);

  return dbOrTx(tx).query.companyInvitations.findFirst({
    where: or(
      eq(companyInvitations.tokenHash, tokenHash),
      eq(companyInvitations.token, cleaned),
    ),
  });
}

/**
 * Trava a linha do convite com `SELECT ... FOR UPDATE` dentro de uma transação
 * para impedir corrida entre aceite simultâneo e revogação.
 */
export async function lockInvitationByRawTokenForUpdate(
  rawToken: string,
  tx: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const cleaned = rawToken.trim();
  if (!cleaned) return undefined;
  const tokenHash = hashOpaqueToken(cleaned);

  const [row] = await tx
    .select()
    .from(companyInvitations)
    .where(
      or(eq(companyInvitations.tokenHash, tokenHash), eq(companyInvitations.token, cleaned)),
    )
    .for("update")
    .limit(1);

  return row;
}

export async function lockInvitationByIdForUpdate(
  id: string,
  tx: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const [row] = await tx
    .select()
    .from(companyInvitations)
    .where(eq(companyInvitations.id, id))
    .for("update")
    .limit(1);

  return row;
}

export async function getInvitationByIdInternal(
  id: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  return dbOrTx(tx).query.companyInvitations.findFirst({
    where: eq(companyInvitations.id, id),
  });
}

/**
 * Lista convites da empresa retornando exclusivamente DTO mínimo sem tokens.
 * Exige explicitamente `company-invitations:manage`.
 */
export async function listInvitationSummariesByCompanyId(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationListItem[]> {
  const ctx = await requireAuthContext();
  if (ctx.kind === "company" && ctx.companyId !== companyId) {
    throw new ForbiddenError();
  }
  if (!can(ctx, "company-invitations:manage")) {
    throw new ForbiddenError();
  }

  return listInvitationSummariesByCompanyIdInternal(companyId, tx);
}

export async function listInvitationSummariesByCompanyIdInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationListItem[]> {
  const rows = await dbOrTx(tx)
    .select({
      id: companyInvitations.id,
      companyId: companyInvitations.companyId,
      email: companyInvitations.email,
      role: companyInvitations.role,
      invitedByName: users.name,
      resentCount: companyInvitations.resentCount,
      lastSentAt: companyInvitations.lastSentAt,
      expiresAt: companyInvitations.expiresAt,
      acceptedAt: companyInvitations.acceptedAt,
      revokedAt: companyInvitations.revokedAt,
      createdAt: companyInvitations.createdAt,
    })
    .from(companyInvitations)
    .leftJoin(users, eq(companyInvitations.invitedByUserId, users.id))
    .where(eq(companyInvitations.companyId, companyId))
    .orderBy(desc(companyInvitations.createdAt));

  const now = new Date();
  return rows.map((row) => ({
    ...row,
    status: deriveInvitationStatus(row, now),
  }));
}

export async function findActiveUnrevokedInvitationInternal(
  email: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const normalized = email.trim().toLowerCase();
  const [row] = await dbOrTx(tx)
    .select()
    .from(companyInvitations)
    .where(
      and(
        eq(companyInvitations.companyId, companyId),
        sql`lower(${companyInvitations.email}) = ${normalized}`,
        isNull(companyInvitations.acceptedAt),
        isNull(companyInvitations.revokedAt),
      ),
    )
    .limit(1);

  return row;
}

export async function revokeInvitationAtomicInternal(
  id: string,
  companyId: string,
  revokedByUserId: string,
  tx: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const [updated] = await tx
    .update(companyInvitations)
    .set({
      revokedAt: new Date(),
      revokedByUserId,
    })
    .where(
      and(
        eq(companyInvitations.id, id),
        eq(companyInvitations.companyId, companyId),
        isNull(companyInvitations.acceptedAt),
        isNull(companyInvitations.revokedAt),
      ),
    )
    .returning();

  return updated;
}

export async function markInvitationAcceptedAtomicInternal(
  id: string,
  acceptedByUserId: string,
  tx: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const now = new Date();
  const [updated] = await tx
    .update(companyInvitations)
    .set({
      acceptedAt: now,
      acceptedByUserId,
    })
    .where(
      and(
        eq(companyInvitations.id, id),
        isNull(companyInvitations.acceptedAt),
        isNull(companyInvitations.revokedAt),
        gt(companyInvitations.expiresAt, now),
      ),
    )
    .returning();

  return updated;
}

export async function countPendingInvitationsByCompany(): Promise<Map<string, number>> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const now = new Date();
  const rows = await db
    .select({
      companyId: companyInvitations.companyId,
      total: count(),
    })
    .from(companyInvitations)
    .where(
      and(
        isNull(companyInvitations.acceptedAt),
        isNull(companyInvitations.revokedAt),
        gt(companyInvitations.expiresAt, now),
      ),
    )
    .groupBy(companyInvitations.companyId);

  return new Map(rows.map((row) => [row.companyId, Number(row.total)]));
}

export async function countPendingInvitationsForCompanyInternal(
  companyId: string,
): Promise<number> {
  const now = new Date();
  const [row] = await db
    .select({ total: count() })
    .from(companyInvitations)
    .where(
      and(
        eq(companyInvitations.companyId, companyId),
        isNull(companyInvitations.acceptedAt),
        isNull(companyInvitations.revokedAt),
        gt(companyInvitations.expiresAt, now),
      ),
    );

  return Number(row?.total ?? 0);
}
