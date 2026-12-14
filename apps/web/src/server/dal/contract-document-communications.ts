import "server-only";

import { and, desc, eq } from "drizzle-orm";

import type {
  ContractDocumentCommunicationChannel,
  ContractDocumentCommunicationKind,
} from "@/schemas/contract-document-communications";
import { db, type DbTransaction } from "@/server/db";
import { contractDocumentCommunications } from "@/server/db/schema";

export type ContractDocumentCommunicationRecord =
  typeof contractDocumentCommunications.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function insertContractDocumentCommunicationInternal(
  companyId: string,
  data: {
    documentId: string;
    signerId?: string | null;
    channel: ContractDocumentCommunicationChannel;
    kind: ContractDocumentCommunicationKind;
    recipient: string;
    subject?: string | null;
    messagePreview?: string | null;
    status: "sent" | "failed";
    providerMessageId?: string | null;
    errorMessage?: string | null;
    sentByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<ContractDocumentCommunicationRecord> {
  const [row] = await dbOrTx(tx)
    .insert(contractDocumentCommunications)
    .values({
      companyId,
      documentId: data.documentId,
      signerId: data.signerId ?? null,
      channel: data.channel,
      kind: data.kind,
      recipient: data.recipient,
      subject: data.subject ?? null,
      messagePreview: data.messagePreview ?? null,
      status: data.status,
      providerMessageId: data.providerMessageId ?? null,
      errorMessage: data.errorMessage ?? null,
      sentByUserId: data.sentByUserId ?? null,
    })
    .returning();
  return row!;
}

export async function listContractDocumentCommunicationsInternal(
  companyId: string,
  documentId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentCommunicationRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(contractDocumentCommunications)
    .where(
      and(
        eq(contractDocumentCommunications.companyId, companyId),
        eq(contractDocumentCommunications.documentId, documentId),
      ),
    )
    .orderBy(desc(contractDocumentCommunications.sentAt));
}
