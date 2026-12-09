import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { serviceOrderEvents } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderEventRecord = typeof serviceOrderEvents.$inferSelect;

export async function listServiceOrderEvents(
  serviceOrderId: string,
  companyId: string,
  options: { publicOnly?: boolean } = {},
  tx?: DbTransaction,
): Promise<ServiceOrderEventRecord[]> {
  const conditions = [
    eq(serviceOrderEvents.companyId, companyId),
    eq(serviceOrderEvents.serviceOrderId, serviceOrderId),
  ];
  if (options.publicOnly) {
    conditions.push(eq(serviceOrderEvents.visibility, "public"));
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrderEvents)
    .where(and(...conditions))
    .orderBy(asc(serviceOrderEvents.createdAt));
}

export async function createServiceOrderEventRecord(
  input: {
    companyId: string;
    serviceOrderId: string;
    eventType: ServiceOrderEventRecord["eventType"];
    visibility?: "internal" | "public";
    actorUserId?: string | null;
    actorLabel?: string | null;
    message: string;
    payload?: Record<string, unknown> | null;
  },
  tx?: DbTransaction,
): Promise<ServiceOrderEventRecord> {
  const [created] = await dbOrTx(tx)
    .insert(serviceOrderEvents)
    .values({
      companyId: input.companyId,
      serviceOrderId: input.serviceOrderId,
      eventType: input.eventType,
      visibility: input.visibility ?? "internal",
      actorUserId: input.actorUserId ?? null,
      actorLabel: input.actorLabel ?? null,
      message: input.message,
      payload: input.payload ?? null,
    })
    .returning();

  return created!;
}
