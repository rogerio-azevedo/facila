import "server-only";

import type { CompanyRole } from "@facila/shared";
import { and, count, desc, eq, gt, isNull } from "drizzle-orm";

import { ForbiddenError, requirePlatformContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { companyInvitations } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyInvitationRecord = typeof companyInvitations.$inferSelect;

export type CreateInvitationInput = {
  companyId: string;
  email: string;
  role: CompanyRole;
  token: string;
  invitedByUserId: string;
  expiresAt: Date;
};

export async function createInvitation(
  input: CreateInvitationInput,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord> {
  const [invitation] = await dbOrTx(tx)
    .insert(companyInvitations)
    .values({
      companyId: input.companyId,
      email: input.email.toLowerCase(),
      role: input.role,
      token: input.token,
      invitedByUserId: input.invitedByUserId,
      expiresAt: input.expiresAt,
    })
    .returning();

  return invitation!;
}

export async function getInvitationByToken(
  token: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  return dbOrTx(tx).query.companyInvitations.findFirst({
    where: eq(companyInvitations.token, token),
  });
}

export async function getInvitationById(
  id: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  return dbOrTx(tx).query.companyInvitations.findFirst({
    where: eq(companyInvitations.id, id),
  });
}

export async function listInvitationsByCompanyId(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord[]> {
  return dbOrTx(tx).query.companyInvitations.findMany({
    where: eq(companyInvitations.companyId, companyId),
    orderBy: [desc(companyInvitations.createdAt)],
  });
}

export async function findPendingInvitation(
  email: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const now = new Date();
  return dbOrTx(tx).query.companyInvitations.findFirst({
    where: and(
      eq(companyInvitations.email, email.toLowerCase()),
      eq(companyInvitations.companyId, companyId),
      isNull(companyInvitations.acceptedAt),
      isNull(companyInvitations.revokedAt),
      gt(companyInvitations.expiresAt, now),
    ),
  });
}

export async function revokeInvitation(
  id: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(companyInvitations)
    .set({ revokedAt: new Date() })
    .where(eq(companyInvitations.id, id))
    .returning();

  return updated;
}

export async function markInvitationAccepted(
  id: string,
  tx?: DbTransaction,
): Promise<CompanyInvitationRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(companyInvitations)
    .set({ acceptedAt: new Date() })
    .where(eq(companyInvitations.id, id))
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

