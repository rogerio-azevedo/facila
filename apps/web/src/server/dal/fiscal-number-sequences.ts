import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { fiscalNumberSequences } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type FiscalNumberSequenceRecord = typeof fiscalNumberSequences.$inferSelect;

export async function getFiscalNumberSequence(
  params: {
    issuerId: string;
    environment: "homologacao" | "producao";
    model?: string;
    series: number;
  },
  tx?: DbTransaction,
): Promise<FiscalNumberSequenceRecord | undefined> {
  return dbOrTx(tx).query.fiscalNumberSequences.findFirst({
    where: and(
      eq(fiscalNumberSequences.issuerId, params.issuerId),
      eq(fiscalNumberSequences.environment, params.environment),
      eq(fiscalNumberSequences.model, params.model ?? "55"),
      eq(fiscalNumberSequences.series, params.series),
    ),
  });
}

/**
 * Aloca atomicamente o próximo número de NF-e por (issuerId, environment, model, series).
 */
export async function allocateNextFiscalNumber(
  params: {
    companyId: string;
    issuerId: string;
    environment: "homologacao" | "producao";
    model?: string;
    series: number;
  },
  tx: DbTransaction,
): Promise<number> {
  const model = params.model ?? "55";
  const [row] = await tx
    .insert(fiscalNumberSequences)
    .values({
      companyId: params.companyId,
      issuerId: params.issuerId,
      environment: params.environment,
      model,
      series: params.series,
      currentNumber: 1,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        fiscalNumberSequences.issuerId,
        fiscalNumberSequences.environment,
        fiscalNumberSequences.model,
        fiscalNumberSequences.series,
      ],
      set: {
        currentNumber: sql`${fiscalNumberSequences.currentNumber} + 1`,
        updatedAt: new Date(),
      },
    })
    .returning({ currentNumber: fiscalNumberSequences.currentNumber });

  return row!.currentNumber;
}

export async function setNextFiscalNumberInternal(
  params: {
    companyId: string;
    issuerId: string;
    environment: "homologacao" | "producao";
    model?: string;
    series: number;
    nextNumber: number;
  },
  tx?: DbTransaction,
): Promise<void> {
  const model = params.model ?? "55";
  const currentNumber = Math.max(0, params.nextNumber - 1);

  await dbOrTx(tx)
    .insert(fiscalNumberSequences)
    .values({
      companyId: params.companyId,
      issuerId: params.issuerId,
      environment: params.environment,
      model,
      series: params.series,
      currentNumber,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        fiscalNumberSequences.issuerId,
        fiscalNumberSequences.environment,
        fiscalNumberSequences.model,
        fiscalNumberSequences.series,
      ],
      set: {
        currentNumber,
        updatedAt: new Date(),
      },
    });
}
