import "server-only";

import type { PendingEvent, RetryStore } from "open-nfse";
import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/server/db";
import { nfseRetryEntries } from "@/server/db/schema";

export type RetryStoreScope = {
  companyId: string;
  issuerId: string;
  environment: "homologacao" | "producao";
  serviceInvoiceId?: string | null;
  /** Quando definido, `list()` retorna apenas entradas vinculadas a esta `serviceInvoiceId`. */
  filterServiceInvoiceId?: string;
};

export type StoredRetryRow = {
  id: string;
  companyId: string;
  issuerId: string;
  serviceInvoiceId: string | null;
  environment: "homologacao" | "producao";
  entry: PendingEvent;
  createdAt: Date;
  updatedAt: Date;
};

function serialize(entry: PendingEvent) {
  return JSON.stringify({
    ...entry,
    firstAttemptAt: entry.firstAttemptAt.toISOString(),
    lastAttemptAt: entry.lastAttemptAt.toISOString(),
    notBefore: entry.notBefore?.toISOString(),
  });
}

function deserialize(payload: string): PendingEvent {
  const parsed = JSON.parse(payload) as PendingEvent & {
    firstAttemptAt: string;
    lastAttemptAt: string;
    notBefore?: string;
  };

  return {
    ...parsed,
    firstAttemptAt: new Date(parsed.firstAttemptAt),
    lastAttemptAt: new Date(parsed.lastAttemptAt),
    notBefore: parsed.notBefore ? new Date(parsed.notBefore) : undefined,
  };
}

export class PostgresRetryStore implements RetryStore {
  constructor(private readonly scope: RetryStoreScope) {}

  async save(entry: PendingEvent): Promise<void> {
    const now = new Date();
    const serialized = serialize(entry);
    const serviceInvoiceId = this.scope.serviceInvoiceId ?? null;

    await db
      .insert(nfseRetryEntries)
      .values({
        id: entry.id,
        companyId: this.scope.companyId,
        issuerId: this.scope.issuerId,
        serviceInvoiceId,
        environment: this.scope.environment,
        payload: serialized,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: nfseRetryEntries.id,
        set: {
          payload: serialized,
          serviceInvoiceId:
            serviceInvoiceId !== null
              ? serviceInvoiceId
              : sql`${nfseRetryEntries.serviceInvoiceId}`,
          updatedAt: now,
        },
      });
  }

  async list(): Promise<readonly PendingEvent[]> {
    const conditions = [
      eq(nfseRetryEntries.companyId, this.scope.companyId),
      eq(nfseRetryEntries.issuerId, this.scope.issuerId),
      eq(nfseRetryEntries.environment, this.scope.environment),
    ];

    if (this.scope.filterServiceInvoiceId) {
      conditions.push(eq(nfseRetryEntries.serviceInvoiceId, this.scope.filterServiceInvoiceId));
    }

    const rows = await db
      .select()
      .from(nfseRetryEntries)
      .where(and(...conditions))
      .orderBy(asc(nfseRetryEntries.updatedAt));

    return rows.map((row) => deserialize(row.payload));
  }

  async delete(id: string): Promise<void> {
    await db
      .delete(nfseRetryEntries)
      .where(
        and(eq(nfseRetryEntries.id, id), eq(nfseRetryEntries.companyId, this.scope.companyId)),
      );
  }
}

export async function listPendingRetryScopesInternal(): Promise<
  Array<{
    companyId: string;
    issuerId: string;
    environment: "homologacao" | "producao";
  }>
> {
  return db
    .selectDistinct({
      companyId: nfseRetryEntries.companyId,
      issuerId: nfseRetryEntries.issuerId,
      environment: nfseRetryEntries.environment,
    })
    .from(nfseRetryEntries);
}

export async function listRetryRowsByScopeInternal(scope: {
  companyId: string;
  issuerId: string;
  environment: "homologacao" | "producao";
}): Promise<StoredRetryRow[]> {
  const rows = await db
    .select()
    .from(nfseRetryEntries)
    .where(
      and(
        eq(nfseRetryEntries.companyId, scope.companyId),
        eq(nfseRetryEntries.issuerId, scope.issuerId),
        eq(nfseRetryEntries.environment, scope.environment),
      ),
    )
    .orderBy(asc(nfseRetryEntries.updatedAt));

  return rows.map((row) => ({
    id: row.id,
    companyId: row.companyId,
    issuerId: row.issuerId,
    serviceInvoiceId: row.serviceInvoiceId,
    environment: row.environment,
    entry: deserialize(row.payload),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));
}

export async function findRetryEntryByServiceInvoiceIdInternal(
  serviceInvoiceId: string,
): Promise<StoredRetryRow | null> {
  const row = await db.query.nfseRetryEntries.findFirst({
    where: eq(nfseRetryEntries.serviceInvoiceId, serviceInvoiceId),
  });

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    companyId: row.companyId,
    issuerId: row.issuerId,
    serviceInvoiceId: row.serviceInvoiceId,
    environment: row.environment,
    entry: deserialize(row.payload),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function deleteRetryEntriesByServiceInvoiceIdInternal(
  companyId: string,
  serviceInvoiceId: string,
): Promise<void> {
  await db
    .delete(nfseRetryEntries)
    .where(
      and(
        eq(nfseRetryEntries.companyId, companyId),
        eq(nfseRetryEntries.serviceInvoiceId, serviceInvoiceId),
      ),
    );
}
