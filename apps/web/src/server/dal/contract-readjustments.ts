import "server-only";

import { and, count, desc, eq, inArray } from "drizzle-orm";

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
  tx?: DbTransaction,
): Promise<ContractReadjustmentRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:read")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  return database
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

export async function countContractReadjustmentsByContractIds(
  contractIds: string[],
): Promise<Map<string, number>> {
  if (contractIds.length === 0) {
    return new Map();
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      contractId: contractReadjustments.contractId,
      total: count(),
    })
    .from(contractReadjustments)
    .where(
      and(
        eq(contractReadjustments.companyId, ctx.companyId),
        inArray(contractReadjustments.contractId, contractIds),
      ),
    )
    .groupBy(contractReadjustments.contractId);

  return new Map(rows.map((row) => [row.contractId, Number(row.total)]));
}

export async function hasContractReadjustments(contractId: string): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:read")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .select({ id: contractReadjustments.id })
    .from(contractReadjustments)
    .where(
      and(
        eq(contractReadjustments.companyId, ctx.companyId),
        eq(contractReadjustments.contractId, contractId),
      ),
    )
    .limit(1);

  return Boolean(row);
}

export async function getLatestContractReadjustment(
  contractId: string,
  tx?: DbTransaction,
): Promise<ContractReadjustmentRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:read")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .select()
    .from(contractReadjustments)
    .where(
      and(
        eq(contractReadjustments.companyId, ctx.companyId),
        eq(contractReadjustments.contractId, contractId),
      ),
    )
    .orderBy(desc(contractReadjustments.effectiveDate), desc(contractReadjustments.createdAt))
    .limit(1);

  return row ?? null;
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

export async function deleteContractReadjustment(
  readjustmentId: string,
  contractId: string,
  tx?: DbTransaction,
): Promise<ContractReadjustmentRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-readjustments:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .delete(contractReadjustments)
    .where(
      and(
        eq(contractReadjustments.id, readjustmentId),
        eq(contractReadjustments.contractId, contractId),
        eq(contractReadjustments.companyId, ctx.companyId),
      ),
    )
    .returning();

  return row ?? null;
}
