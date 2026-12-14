import "server-only";

import { eq, sql } from "drizzle-orm";

import type { CompanyContractSettingsInput } from "@/schemas/company-contract-settings";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { companyContractSettings } from "@/server/db/schema";
import { can } from "@/server/policies";

export type CompanyContractSettingsRecord = typeof companyContractSettings.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function getOrCreateCompanyContractSettingsInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyContractSettingsRecord> {
  const database = dbOrTx(tx);
  const existing = await database.query.companyContractSettings.findFirst({
    where: eq(companyContractSettings.companyId, companyId),
  });
  if (existing) return existing;

  const [inserted] = await database
    .insert(companyContractSettings)
    .values({ companyId })
    .onConflictDoNothing()
    .returning();

  if (inserted) return inserted;

  const retry = await database.query.companyContractSettings.findFirst({
    where: eq(companyContractSettings.companyId, companyId),
  });
  if (!retry) {
    throw new Error("company-contract-settings-init-failed");
  }
  return retry;
}

export async function getCompanyContractSettings(): Promise<CompanyContractSettingsRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contracts:read") && !can(ctx, "contract-documents:read")) {
    throw new ForbiddenError();
  }
  return getOrCreateCompanyContractSettingsInternal(ctx.companyId);
}

export async function upsertCompanyContractSettings(
  input: CompanyContractSettingsInput,
  tx?: DbTransaction,
): Promise<CompanyContractSettingsRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-settings:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const now = new Date();

  const [row] = await database
    .insert(companyContractSettings)
    .values({
      companyId: ctx.companyId,
      codePrefix: input.codePrefix,
      defaultForumCity: input.defaultForumCity,
      defaultForumState: input.defaultForumState,
      legalRepName: input.legalRepName,
      legalRepCpf: input.legalRepCpf,
      legalRepRole: input.legalRepRole,
      legalRepEmail: input.legalRepEmail,
      defaultPadesIssuerId: input.defaultPadesIssuerId,
      sealWithPlatformCertificate: input.sealWithPlatformCertificate,
      autoActivateContractOnSign: input.autoActivateContractOnSign,
      defaultExpirationDays: input.defaultExpirationDays,
      expiryAlertDays: input.expiryAlertDays,
      signatureReminderDays: input.signatureReminderDays,
      updatedByUserId: ctx.userId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: companyContractSettings.companyId,
      set: {
        codePrefix: input.codePrefix,
        defaultForumCity: input.defaultForumCity,
        defaultForumState: input.defaultForumState,
        legalRepName: input.legalRepName,
        legalRepCpf: input.legalRepCpf,
        legalRepRole: input.legalRepRole,
        legalRepEmail: input.legalRepEmail,
        defaultPadesIssuerId: input.defaultPadesIssuerId,
        sealWithPlatformCertificate: input.sealWithPlatformCertificate,
        autoActivateContractOnSign: input.autoActivateContractOnSign,
        defaultExpirationDays: input.defaultExpirationDays,
        expiryAlertDays: input.expiryAlertDays,
        signatureReminderDays: input.signatureReminderDays,
        updatedByUserId: ctx.userId,
        updatedAt: now,
      },
    })
    .returning();

  return row!;
}

/**
 * Aloca atomicamente o próximo número sequencial de documento contratual da empresa.
 */
export async function allocateNextContractDocumentNumberInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<{ documentNumber: number; codePrefix: string }> {
  await getOrCreateCompanyContractSettingsInternal(companyId, tx);

  const [updated] = await tx
    .update(companyContractSettings)
    .set({
      nextDocumentNumber: sql`${companyContractSettings.nextDocumentNumber} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(companyContractSettings.companyId, companyId))
    .returning({
      allocatedAfter: companyContractSettings.nextDocumentNumber,
      codePrefix: companyContractSettings.codePrefix,
    });

  if (!updated) {
    throw new Error("contract-document-number-allocation-failed");
  }

  return {
    documentNumber: updated.allocatedAfter - 1,
    codePrefix: updated.codePrefix || "CTR",
  };
}
