import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import {
  serviceOrderChecklists,
  type ServiceOrderChecklistEntry,
} from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderChecklistRecord = typeof serviceOrderChecklists.$inferSelect;

export async function listServiceOrderChecklists(
  serviceOrderId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderChecklistRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(serviceOrderChecklists)
    .where(
      and(
        eq(serviceOrderChecklists.companyId, companyId),
        eq(serviceOrderChecklists.serviceOrderId, serviceOrderId),
      ),
    )
    .orderBy(asc(serviceOrderChecklists.createdAt));
}

export async function getServiceOrderChecklistById(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderChecklistRecord | undefined> {
  return dbOrTx(tx).query.serviceOrderChecklists.findFirst({
    where: and(
      eq(serviceOrderChecklists.id, id),
      eq(serviceOrderChecklists.companyId, companyId),
    ),
  });
}

export async function createServiceOrderChecklistRecord(
  input: {
    companyId: string;
    serviceOrderId: string;
    templateId: string | null;
    title: string;
    items: ServiceOrderChecklistEntry[];
  },
  tx?: DbTransaction,
): Promise<ServiceOrderChecklistRecord> {
  const completedCount = input.items.filter((i) => i.status !== "pending").length;
  const hasNonConformity = input.items.some((i) => i.status === "fail");

  const [created] = await dbOrTx(tx)
    .insert(serviceOrderChecklists)
    .values({
      companyId: input.companyId,
      serviceOrderId: input.serviceOrderId,
      templateId: input.templateId,
      title: input.title,
      items: input.items,
      completedCount,
      totalCount: input.items.length,
      hasNonConformity,
    })
    .returning();

  return created!;
}

export async function updateServiceOrderChecklistItems(
  id: string,
  companyId: string,
  items: ServiceOrderChecklistEntry[],
  tx?: DbTransaction,
): Promise<ServiceOrderChecklistRecord | undefined> {
  const completedCount = items.filter((i) => i.status !== "pending").length;
  const hasNonConformity = items.some((i) => i.status === "fail");

  const [updated] = await dbOrTx(tx)
    .update(serviceOrderChecklists)
    .set({
      items,
      completedCount,
      totalCount: items.length,
      hasNonConformity,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(serviceOrderChecklists.id, id),
        eq(serviceOrderChecklists.companyId, companyId),
      ),
    )
    .returning();

  return updated;
}
