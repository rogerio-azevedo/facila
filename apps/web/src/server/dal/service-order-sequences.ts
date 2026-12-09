import "server-only";

import { sql } from "drizzle-orm";

import type { DbTransaction } from "@/server/db";
import { serviceOrderSequences } from "@/server/db/schema";

export async function allocateNextServiceOrderNumber(
  companyId: string,
  tx: DbTransaction,
): Promise<number> {
  const [row] = await tx
    .insert(serviceOrderSequences)
    .values({
      companyId,
      currentNumber: 1,
    })
    .onConflictDoUpdate({
      target: serviceOrderSequences.companyId,
      set: {
        currentNumber: sql`${serviceOrderSequences.currentNumber} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ currentNumber: serviceOrderSequences.currentNumber });

  return row!.currentNumber;
}
