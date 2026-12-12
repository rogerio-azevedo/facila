import "server-only";

import { eq } from "drizzle-orm";

import type { CompanyCrmSettingsInput } from "@/schemas/company-crm-settings";
import { db, type DbTransaction } from "@/server/db";
import { companyCrmSettings } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CompanyCrmSettingsRecord = typeof companyCrmSettings.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function getCompanyCrmSettingsInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyCrmSettingsRecord | null> {
  const row = await dbOrTx(tx).query.companyCrmSettings.findFirst({
    where: eq(companyCrmSettings.companyId, companyId),
  });
  return row ?? null;
}

export async function createDefaultCompanyCrmSettingsInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<CompanyCrmSettingsRecord> {
  const [inserted] = await dbOrTx(tx)
    .insert(companyCrmSettings)
    .values({
      companyId,
      enabled: true,
    })
    .onConflictDoNothing({ target: companyCrmSettings.companyId })
    .returning();

  if (inserted) return inserted;
  const existing = await getCompanyCrmSettingsInternal(companyId, tx);
  if (!existing) {
    throw new Error("Falha ao inicializar configurações de CRM.");
  }
  return existing;
}

export async function getCompanyCrmSettings(): Promise<CompanyCrmSettingsRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return getCompanyCrmSettingsInternal(ctx.companyId);
}

export async function upsertCompanyCrmSettings(
  input: CompanyCrmSettingsInput,
  tx?: DbTransaction,
): Promise<CompanyCrmSettingsRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:settings:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const existing = await getCompanyCrmSettingsInternal(ctx.companyId, tx);

  if (existing) {
    const [updated] = await database
      .update(companyCrmSettings)
      .set({
        enabled: input.enabled,
        allowSalesCreateClient: input.allowSalesCreateClient,
        allowSalesViewTeamAnalytics: input.allowSalesViewTeamAnalytics,
        defaultFirstResponseSlaMinutes: input.defaultFirstResponseSlaMinutes,
        inactiveClientDays: input.inactiveClientDays,
        proposalValidDaysDefault: input.proposalValidDaysDefault,
        whatsappDefaultTemplate: input.whatsappDefaultTemplate,
        proposalTermsDefault: input.proposalTermsDefault ?? null,
        proposalEmailSubjectTemplate: input.proposalEmailSubjectTemplate,
        proposalEmailBodyTemplate: input.proposalEmailBodyTemplate,
        autoMoveStageOnProposalSent: input.autoMoveStageOnProposalSent,
        notifyOwnerOnProposalEvents: input.notifyOwnerOnProposalEvents,
        allowSalesViewMargin: input.allowSalesViewMargin,
        timezone: input.timezone,
        updatedByUserId: ctx.userId,
        updatedAt: new Date(),
      })
      .where(eq(companyCrmSettings.companyId, ctx.companyId))
      .returning();
    return updated;
  }

  const [created] = await database
    .insert(companyCrmSettings)
    .values({
      companyId: ctx.companyId,
      enabled: input.enabled,
      allowSalesCreateClient: input.allowSalesCreateClient,
      allowSalesViewTeamAnalytics: input.allowSalesViewTeamAnalytics,
      defaultFirstResponseSlaMinutes: input.defaultFirstResponseSlaMinutes,
      inactiveClientDays: input.inactiveClientDays,
      proposalValidDaysDefault: input.proposalValidDaysDefault,
      whatsappDefaultTemplate: input.whatsappDefaultTemplate,
      proposalTermsDefault: input.proposalTermsDefault ?? null,
      proposalEmailSubjectTemplate: input.proposalEmailSubjectTemplate,
      proposalEmailBodyTemplate: input.proposalEmailBodyTemplate,
      autoMoveStageOnProposalSent: input.autoMoveStageOnProposalSent,
      notifyOwnerOnProposalEvents: input.notifyOwnerOnProposalEvents,
      allowSalesViewMargin: input.allowSalesViewMargin,
      timezone: input.timezone,
      updatedByUserId: ctx.userId,
    })
    .returning();
  return created;
}
