import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import type {
  BillingCommunicationChannel,
  BillingCommunicationKind,
  BillingCommunicationStatus,
} from "@/schemas/billing-communications";
import { db, type DbTransaction } from "@/server/db";
import { billingCommunications } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type BillingCommunicationRecord = typeof billingCommunications.$inferSelect;

export type BillingCommunicationDTO = {
  id: string;
  accountReceivableId: string;
  channel: BillingCommunicationChannel;
  kind: BillingCommunicationKind;
  recipient: string;
  subject: string | null;
  status: BillingCommunicationStatus;
  errorMessage: string | null;
  sentAt: Date;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listBillingCommunicationsByReceivable(
  accountReceivableId: string,
  limit = 50,
): Promise<BillingCommunicationDTO[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "billing-communications:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select()
    .from(billingCommunications)
    .where(
      and(
        eq(billingCommunications.companyId, ctx.companyId),
        eq(billingCommunications.accountReceivableId, accountReceivableId),
      ),
    )
    .orderBy(desc(billingCommunications.sentAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.id,
    accountReceivableId: row.accountReceivableId,
    channel: row.channel as BillingCommunicationChannel,
    kind: row.kind as BillingCommunicationKind,
    recipient: row.recipient,
    subject: row.subject,
    status: row.status as BillingCommunicationStatus,
    errorMessage: row.errorMessage,
    sentAt: row.sentAt,
  }));
}

export async function insertBillingCommunicationForCompany(
  params: {
    companyId: string;
    accountReceivableId: string;
    channel: BillingCommunicationChannel;
    kind: BillingCommunicationKind;
    recipient: string;
    subject?: string | null;
    status: BillingCommunicationStatus;
    providerMessageId?: string | null;
    errorMessage?: string | null;
    sentByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<BillingCommunicationRecord> {
  const [created] = await dbOrTx(tx)
    .insert(billingCommunications)
    .values({
      companyId: params.companyId,
      accountReceivableId: params.accountReceivableId,
      channel: params.channel,
      kind: params.kind,
      recipient: params.recipient,
      subject: params.subject ?? null,
      status: params.status,
      providerMessageId: params.providerMessageId ?? null,
      errorMessage: params.errorMessage ?? null,
      sentByUserId: params.sentByUserId ?? null,
    })
    .returning();

  return created!;
}

/**
 * Garante idempotência diária (fuso de Brasília) na régua de cobrança automática.
 */
export async function hasSentDunningCommunicationTodayForCompany(params: {
  companyId: string;
  accountReceivableId: string;
  kind: BillingCommunicationKind;
  todayBrazilYmd: string;
}): Promise<boolean> {
  const [row] = await db
    .select({ id: billingCommunications.id })
    .from(billingCommunications)
    .where(
      and(
        eq(billingCommunications.companyId, params.companyId),
        eq(billingCommunications.accountReceivableId, params.accountReceivableId),
        eq(billingCommunications.kind, params.kind),
        eq(billingCommunications.status, "sent"),
        sql`(${billingCommunications.sentAt} AT TIME ZONE 'America/Sao_Paulo')::date = ${params.todayBrazilYmd}::date`,
      ),
    )
    .limit(1);

  return Boolean(row);
}
