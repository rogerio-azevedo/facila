import "server-only";

import { desc, eq } from "drizzle-orm";

import { ForbiddenError, requireAuthContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { companyAccessEvents, type CompanyAccessEventType } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type CompanyAccessEventItem = {
  id: string;
  companyId: string;
  actorUserId: string | null;
  actorLabel: string | null;
  isActingAs: boolean;
  targetUserId: string | null;
  targetMemberId: string | null;
  targetInvitationId: string | null;
  targetEmail: string | null;
  eventType: CompanyAccessEventType;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
};

export async function recordCompanyAccessEventInternal(
  input: {
    companyId: string;
    actorUserId?: string | null;
    actorLabel?: string | null;
    isActingAs?: boolean;
    targetUserId?: string | null;
    targetMemberId?: string | null;
    targetInvitationId?: string | null;
    targetEmail?: string | null;
    eventType: CompanyAccessEventType;
    beforeSnapshot?: Record<string, unknown> | null;
    afterSnapshot?: Record<string, unknown> | null;
    metadata?: Record<string, unknown> | null;
  },
  tx?: DbTransaction,
) {
  const [created] = await dbOrTx(tx)
    .insert(companyAccessEvents)
    .values({
      companyId: input.companyId,
      actorUserId: input.actorUserId ?? null,
      actorLabel: input.actorLabel ?? null,
      isActingAs: Boolean(input.isActingAs),
      targetUserId: input.targetUserId ?? null,
      targetMemberId: input.targetMemberId ?? null,
      targetInvitationId: input.targetInvitationId ?? null,
      targetEmail: input.targetEmail ?? null,
      eventType: input.eventType,
      beforeSnapshot: input.beforeSnapshot ?? null,
      afterSnapshot: input.afterSnapshot ?? null,
      metadata: input.metadata ?? null,
    })
    .returning();

  return created!;
}

export async function listCompanyAccessEvents(
  companyId: string,
  limit = 60,
): Promise<CompanyAccessEventItem[]> {
  const ctx = await requireAuthContext();
  if (ctx.kind === "company" && ctx.companyId !== companyId) {
    throw new ForbiddenError();
  }
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: companyAccessEvents.id,
      companyId: companyAccessEvents.companyId,
      actorUserId: companyAccessEvents.actorUserId,
      actorLabel: companyAccessEvents.actorLabel,
      isActingAs: companyAccessEvents.isActingAs,
      targetUserId: companyAccessEvents.targetUserId,
      targetMemberId: companyAccessEvents.targetMemberId,
      targetInvitationId: companyAccessEvents.targetInvitationId,
      targetEmail: companyAccessEvents.targetEmail,
      eventType: companyAccessEvents.eventType,
      beforeSnapshot: companyAccessEvents.beforeSnapshot,
      afterSnapshot: companyAccessEvents.afterSnapshot,
      metadata: companyAccessEvents.metadata,
      createdAt: companyAccessEvents.createdAt,
    })
    .from(companyAccessEvents)
    .where(eq(companyAccessEvents.companyId, companyId))
    .orderBy(desc(companyAccessEvents.createdAt))
    .limit(limit);
}
