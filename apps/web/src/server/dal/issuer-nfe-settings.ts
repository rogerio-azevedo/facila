import "server-only";

import { and, eq } from "drizzle-orm";

import type { IssuerNfeSettingsInput } from "@/schemas/issuer-nfe-settings";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import { issuerNfeSettings } from "@/server/db/schema";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type IssuerNfeSettingsRecord = typeof issuerNfeSettings.$inferSelect;

export async function getIssuerNfeSettings(
  issuerId: string,
  tx?: DbTransaction,
): Promise<IssuerNfeSettingsRecord | undefined> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx).query.issuerNfeSettings.findFirst({
    where: and(
      eq(issuerNfeSettings.issuerId, issuerId),
      eq(issuerNfeSettings.companyId, ctx.companyId),
    ),
  });
}

export async function getIssuerNfeSettingsInternal(
  issuerId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<IssuerNfeSettingsRecord | undefined> {
  return dbOrTx(tx).query.issuerNfeSettings.findFirst({
    where: and(
      eq(issuerNfeSettings.issuerId, issuerId),
      eq(issuerNfeSettings.companyId, companyId),
    ),
  });
}

export async function listEnabledIssuerNfeSettings(
  tx?: DbTransaction,
): Promise<IssuerNfeSettingsRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }

  return dbOrTx(tx)
    .select()
    .from(issuerNfeSettings)
    .where(
      and(
        eq(issuerNfeSettings.companyId, ctx.companyId),
        eq(issuerNfeSettings.enabled, true),
      ),
    );
}

export async function upsertIssuerNfeSettingsRecord(
  companyId: string,
  input: Omit<IssuerNfeSettingsInput, "nextNumberOverride">,
  tx?: DbTransaction,
): Promise<IssuerNfeSettingsRecord> {
  const existing = await getIssuerNfeSettingsInternal(input.issuerId, companyId, tx);

  if (existing) {
    const [updated] = await dbOrTx(tx)
      .update(issuerNfeSettings)
      .set({
        enabled: input.enabled,
        crt: input.crt,
        nfeEnvironment: input.nfeEnvironment,
        defaultSeries: input.defaultSeries,
        defaultNatOp: input.defaultNatOp,
        defaultCsosn: input.defaultCsosn,
        defaultIcmsCst: input.defaultIcmsCst,
        defaultOrigin: input.defaultOrigin,
        pCredSn: input.pCredSn.toFixed(4),
        defaultPisCst: input.defaultPisCst,
        defaultCofinsCst: input.defaultCofinsCst,
        defaultIpiCst: input.defaultIpiCst,
        defaultIpiCenq: input.defaultIpiCenq,
        respTecCnpj: input.respTecCnpj ?? null,
        respTecContact: input.respTecContact ?? null,
        respTecEmail: input.respTecEmail ?? null,
        respTecPhone: input.respTecPhone ?? null,
        updatedAt: new Date(),
      })
      .where(eq(issuerNfeSettings.id, existing.id))
      .returning();

    return updated!;
  }

  const [created] = await dbOrTx(tx)
    .insert(issuerNfeSettings)
    .values({
      companyId,
      issuerId: input.issuerId,
      enabled: input.enabled,
      crt: input.crt,
      nfeEnvironment: input.nfeEnvironment,
      defaultSeries: input.defaultSeries,
      defaultNatOp: input.defaultNatOp,
      defaultCsosn: input.defaultCsosn,
      defaultIcmsCst: input.defaultIcmsCst,
      defaultOrigin: input.defaultOrigin,
      pCredSn: input.pCredSn.toFixed(4),
      defaultPisCst: input.defaultPisCst,
      defaultCofinsCst: input.defaultCofinsCst,
      defaultIpiCst: input.defaultIpiCst,
      defaultIpiCenq: input.defaultIpiCenq,
      respTecCnpj: input.respTecCnpj ?? null,
      respTecContact: input.respTecContact ?? null,
      respTecEmail: input.respTecEmail ?? null,
      respTecPhone: input.respTecPhone ?? null,
    })
    .returning();

  return created!;
}

export async function updateIssuerIeCheckResult(
  issuerId: string,
  companyId: string,
  result: { status: string; message: string },
  tx?: DbTransaction,
): Promise<void> {
  const existing = await getIssuerNfeSettingsInternal(issuerId, companyId, tx);
  if (existing) {
    await dbOrTx(tx)
      .update(issuerNfeSettings)
      .set({
        ieCheckStatus: result.status,
        ieCheckMessage: result.message,
        ieCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(issuerNfeSettings.id, existing.id));
    return;
  }

  await dbOrTx(tx).insert(issuerNfeSettings).values({
    companyId,
    issuerId,
    enabled: false,
    ieCheckStatus: result.status,
    ieCheckMessage: result.message,
    ieCheckedAt: new Date(),
  });
}
