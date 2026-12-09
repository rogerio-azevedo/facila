import "server-only";

import { and, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { mobileSyncMutations } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type MobileSyncMutationRecord = typeof mobileSyncMutations.$inferSelect;

export async function findMobileSyncMutation(
  companyId: string,
  clientMutationId: string,
  tx?: DbTransaction,
): Promise<MobileSyncMutationRecord | undefined> {
  return dbOrTx(tx).query.mobileSyncMutations.findFirst({
    where: and(
      eq(mobileSyncMutations.companyId, companyId),
      eq(mobileSyncMutations.clientMutationId, clientMutationId),
    ),
  });
}

export async function recordMobileSyncMutation(
  input: {
    companyId: string;
    userId: string;
    clientMutationId: string;
    mutationType: string;
    entityId?: string | null;
  },
  tx?: DbTransaction,
): Promise<MobileSyncMutationRecord> {
  const [created] = await dbOrTx(tx)
    .insert(mobileSyncMutations)
    .values({
      companyId: input.companyId,
      userId: input.userId,
      clientMutationId: input.clientMutationId,
      mutationType: input.mutationType,
      entityId: input.entityId ?? null,
    })
    .returning();

  return created!;
}
