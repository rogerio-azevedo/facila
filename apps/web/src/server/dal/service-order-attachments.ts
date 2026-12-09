import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { serviceOrderAttachments } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type ServiceOrderAttachmentRecord = typeof serviceOrderAttachments.$inferSelect;

export async function listServiceOrderAttachments(
  serviceOrderId: string,
  companyId: string,
  options: { publicOnly?: boolean } = {},
  tx?: DbTransaction,
): Promise<ServiceOrderAttachmentRecord[]> {
  const conditions = [
    eq(serviceOrderAttachments.companyId, companyId),
    eq(serviceOrderAttachments.serviceOrderId, serviceOrderId),
  ];
  if (options.publicOnly) {
    conditions.push(eq(serviceOrderAttachments.visibility, "public"));
  }

  return dbOrTx(tx)
    .select()
    .from(serviceOrderAttachments)
    .where(and(...conditions))
    .orderBy(desc(serviceOrderAttachments.createdAt));
}

export async function getServiceOrderAttachmentById(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderAttachmentRecord | undefined> {
  return dbOrTx(tx).query.serviceOrderAttachments.findFirst({
    where: and(
      eq(serviceOrderAttachments.id, id),
      eq(serviceOrderAttachments.companyId, companyId),
    ),
  });
}

export async function createServiceOrderAttachmentRecord(
  input: {
    companyId: string;
    serviceOrderId: string;
    kind: ServiceOrderAttachmentRecord["kind"];
    visibility: "internal" | "public";
    fileKey: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    caption?: string | null;
    uploadedByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<ServiceOrderAttachmentRecord> {
  const [created] = await dbOrTx(tx)
    .insert(serviceOrderAttachments)
    .values({
      companyId: input.companyId,
      serviceOrderId: input.serviceOrderId,
      kind: input.kind,
      visibility: input.visibility,
      fileKey: input.fileKey,
      fileName: input.fileName,
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      caption: input.caption ?? null,
      uploadedByUserId: input.uploadedByUserId ?? null,
    })
    .returning();

  return created!;
}

export async function deleteServiceOrderAttachmentRecord(
  id: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<ServiceOrderAttachmentRecord | undefined> {
  const [deleted] = await dbOrTx(tx)
    .delete(serviceOrderAttachments)
    .where(
      and(
        eq(serviceOrderAttachments.id, id),
        eq(serviceOrderAttachments.companyId, companyId),
      ),
    )
    .returning();

  return deleted;
}
