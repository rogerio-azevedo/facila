import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { crmProposalCommunications } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmProposalCommunicationRecord = typeof crmProposalCommunications.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmProposalCommunicationsByProposalId(
  proposalId: string,
): Promise<CrmProposalCommunicationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmProposalCommunications)
    .where(
      and(
        eq(crmProposalCommunications.companyId, ctx.companyId),
        eq(crmProposalCommunications.proposalId, proposalId),
      ),
    )
    .orderBy(desc(crmProposalCommunications.sentAt));
}

export async function listCrmProposalCommunicationsByProposalIds(
  proposalIds: string[],
): Promise<CrmProposalCommunicationRecord[]> {
  if (proposalIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmProposalCommunications)
    .where(
      and(
        eq(crmProposalCommunications.companyId, ctx.companyId),
        inArray(crmProposalCommunications.proposalId, proposalIds),
      ),
    )
    .orderBy(desc(crmProposalCommunications.sentAt));
}

export async function insertCrmProposalCommunicationInternal(
  companyId: string,
  input: {
    proposalId: string;
    opportunityId: string;
    channel: "email" | "whatsapp_link" | "public_link";
    recipient: string;
    subject?: string | null;
    messagePreview?: string | null;
    includePdfAttachment?: boolean;
    status: "sent" | "failed";
    providerMessageId?: string | null;
    errorMessage?: string | null;
    sentByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<CrmProposalCommunicationRecord> {
  const [created] = await dbOrTx(tx)
    .insert(crmProposalCommunications)
    .values({
      companyId,
      proposalId: input.proposalId,
      opportunityId: input.opportunityId,
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject ?? null,
      messagePreview: input.messagePreview ?? null,
      includePdfAttachment: input.includePdfAttachment ?? false,
      status: input.status,
      providerMessageId: input.providerMessageId ?? null,
      errorMessage: input.errorMessage ?? null,
      sentByUserId: input.sentByUserId ?? null,
    })
    .returning();
  return created;
}
