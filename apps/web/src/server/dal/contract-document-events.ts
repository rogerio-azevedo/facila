import "server-only";

import crypto from "node:crypto";
import { and, asc, desc, eq } from "drizzle-orm";

import type { ContractDocumentEventType } from "@/schemas/contract-document-events";
import { db, type DbTransaction } from "@/server/db";
import { contractDocumentEvents } from "@/server/db/schema";

export type ContractDocumentEventRecord = typeof contractDocumentEvents.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export function computeContractEventHash(params: {
  previousEventHash: string | null;
  documentId: string;
  signerId: string | null;
  eventType: string;
  actorType: string;
  actorLabel: string | null;
  summary: string;
  ipAddress: string | null;
  occurredAtIso: string;
  metadataJson: Record<string, unknown> | null;
}): string {
  const payload = JSON.stringify({
    prev: params.previousEventHash ?? "GENESIS",
    doc: params.documentId,
    signer: params.signerId,
    type: params.eventType,
    actorType: params.actorType,
    actorLabel: params.actorLabel,
    summary: params.summary,
    ip: params.ipAddress,
    at: params.occurredAtIso,
    meta: params.metadataJson ?? null,
  });
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

/**
 * Trilha de auditoria estritamente append-only com encadeamento criptográfico (Hash Chain).
 * Cada registro aponta para o SHA-256 do evento anterior, tornando adulterações detectáveis.
 */
export async function appendContractDocumentEventInternal(
  companyId: string,
  data: {
    documentId: string;
    signerId?: string | null;
    eventType: ContractDocumentEventType;
    actorType: "internal_user" | "signer" | "system";
    actorUserId?: string | null;
    actorLabel?: string | null;
    summary: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    metadataJson?: Record<string, unknown> | null;
  },
  tx?: DbTransaction,
): Promise<ContractDocumentEventRecord> {
  const database = dbOrTx(tx);

  const [lastEvent] = await database
    .select({ eventHash: contractDocumentEvents.eventHash })
    .from(contractDocumentEvents)
    .where(
      and(
        eq(contractDocumentEvents.companyId, companyId),
        eq(contractDocumentEvents.documentId, data.documentId),
      ),
    )
    .orderBy(desc(contractDocumentEvents.occurredAt), desc(contractDocumentEvents.id))
    .limit(1);

  const occurredAt = new Date();
  const previousEventHash = lastEvent?.eventHash ?? null;
  const eventHash = computeContractEventHash({
    previousEventHash,
    documentId: data.documentId,
    signerId: data.signerId ?? null,
    eventType: data.eventType,
    actorType: data.actorType,
    actorLabel: data.actorLabel ?? null,
    summary: data.summary,
    ipAddress: data.ipAddress ?? null,
    occurredAtIso: occurredAt.toISOString(),
    metadataJson: data.metadataJson ?? null,
  });

  const [row] = await database
    .insert(contractDocumentEvents)
    .values({
      companyId,
      documentId: data.documentId,
      signerId: data.signerId ?? null,
      eventType: data.eventType,
      actorType: data.actorType,
      actorUserId: data.actorUserId ?? null,
      actorLabel: data.actorLabel ?? null,
      summary: data.summary,
      ipAddress: data.ipAddress ?? null,
      userAgent: data.userAgent ?? null,
      metadataJson: data.metadataJson ?? null,
      previousEventHash,
      eventHash,
      occurredAt,
    })
    .returning();

  return row!;
}

export async function listContractDocumentEventsInternal(
  companyId: string,
  documentId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentEventRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(contractDocumentEvents)
    .where(
      and(
        eq(contractDocumentEvents.companyId, companyId),
        eq(contractDocumentEvents.documentId, documentId),
      ),
    )
    .orderBy(asc(contractDocumentEvents.occurredAt), asc(contractDocumentEvents.id));
}
