import "server-only";

import { and, asc, desc, eq } from "drizzle-orm";

import type { BankReconciliationRuleInput } from "@/schemas/bank-reconciliation-rules";
import { db, type DbTransaction } from "@/server/db";
import { bankReconciliationRules } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type BankReconciliationRuleRecord = typeof bankReconciliationRules.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listBankReconciliationRules(): Promise<BankReconciliationRuleRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-reconciliation-rules:read")) {
    throw new ForbiddenError();
  }

  return db
    .select()
    .from(bankReconciliationRules)
    .where(eq(bankReconciliationRules.companyId, ctx.companyId))
    .orderBy(asc(bankReconciliationRules.priority), desc(bankReconciliationRules.createdAt));
}

export async function listActiveReconciliationRulesForCompanyInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<BankReconciliationRuleRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(bankReconciliationRules)
    .where(
      and(
        eq(bankReconciliationRules.companyId, companyId),
        eq(bankReconciliationRules.isActive, true),
      ),
    )
    .orderBy(asc(bankReconciliationRules.priority), desc(bankReconciliationRules.createdAt));
}

export async function createBankReconciliationRule(
  input: BankReconciliationRuleInput,
  tx?: DbTransaction,
): Promise<BankReconciliationRuleRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-reconciliation-rules:manage")) {
    throw new ForbiddenError();
  }

  const [created] = await dbOrTx(tx)
    .insert(bankReconciliationRules)
    .values({
      companyId: ctx.companyId,
      bankAccountId: input.bankAccountId ?? null,
      matchText: input.matchText,
      direction: input.direction,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      supplierId: input.supplierId ?? null,
      autoApply: input.autoApply,
      priority: input.priority,
      isActive: input.isActive,
    })
    .returning();

  return created!;
}

export async function updateBankReconciliationRule(
  ruleId: string,
  input: BankReconciliationRuleInput,
  tx?: DbTransaction,
): Promise<BankReconciliationRuleRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-reconciliation-rules:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(bankReconciliationRules)
    .set({
      bankAccountId: input.bankAccountId ?? null,
      matchText: input.matchText,
      direction: input.direction,
      categoryId: input.categoryId ?? null,
      costCenterId: input.costCenterId ?? null,
      supplierId: input.supplierId ?? null,
      autoApply: input.autoApply,
      priority: input.priority,
      isActive: input.isActive,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankReconciliationRules.companyId, ctx.companyId),
        eq(bankReconciliationRules.id, ruleId),
      ),
    )
    .returning();

  return updated ?? null;
}

export async function deleteBankReconciliationRule(
  ruleId: string,
  tx?: DbTransaction,
): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-reconciliation-rules:manage")) {
    throw new ForbiddenError();
  }

  const deleted = await dbOrTx(tx)
    .delete(bankReconciliationRules)
    .where(
      and(
        eq(bankReconciliationRules.companyId, ctx.companyId),
        eq(bankReconciliationRules.id, ruleId),
      ),
    )
    .returning({ id: bankReconciliationRules.id });

  return deleted.length > 0;
}

export async function deleteAllBankReconciliationRulesForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx
    .delete(bankReconciliationRules)
    .where(eq(bankReconciliationRules.companyId, companyId));
}
