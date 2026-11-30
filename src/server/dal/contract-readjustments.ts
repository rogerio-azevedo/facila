import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { contractReadjustments } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type ContractReadjustmentRecord = typeof contractReadjustments.$inferSelect;

export type CreateContractReadjustmentData = {
  contractId: string;
  previousAmount: string;
  newAmount: string;
  percentApplied: string;
  indexUsed: "IPCA" | "IGPM" | "INPC" | "FIXED";
  effectiveDate: Date;
  notes?: string | null;
  appliedByUserId: string;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listContractReadjustments(
  contractId: string,
): Promise<ContractReadjustmentRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:read")) {
    throw new ForbiddenError();
  }

  return db
    .select()
    .from(contractReadjustments)
    .where(
      and(
        eq(contractReadjustments.companyId, ctx.companyId),
        eq(contractReadjustments.contractId, contractId),
      ),
    )
    .orderBy(desc(contractReadjustments.effectiveDate), desc(contractReadjustments.createdAt));
}

export async function createContractReadjustment(
  data: CreateContractReadjustmentData,
  tx?: DbTransaction,
): Promise<ContractReadjustmentRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(contractReadjustments)
    .values({
      companyId: ctx.companyId,
      contractId: data.contractId,
      previousAmount: data.previousAmount,
      newAmount: data.newAmount,
      percentApplied: data.percentApplied,
      indexUsed: data.indexUsed,
      effectiveDate: data.effectiveDate,
      notes: data.notes ?? null,
      appliedByUserId: data.appliedByUserId,
    })
    .returning();

  return row!;
}
