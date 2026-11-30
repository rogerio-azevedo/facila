import "server-only";

import { and, asc, desc, eq, inArray } from "drizzle-orm";

import type { IssuerServiceProfileInput } from "@/schemas/issuer-service-profiles";
import { db, type DbTransaction } from "@/server/db";
import { cnaeCodes, issuerServiceProfiles, issuers } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getIssuerById } from "@/server/dal/issuers";
import { can } from "@/server/policies";

export type IssuerServiceProfileRecord = typeof issuerServiceProfiles.$inferSelect;

export type IssuerServiceProfileListItem = IssuerServiceProfileRecord & {
  cnaeDescription: string | null;
};

export type IssuerServiceProfileOption = {
  id: string;
  issuerId: string;
  name: string;
  defaultDescription: string | null;
  defaultCategoryId: string | null;
  cnaeCode: string;
  nationalServiceCode: string;
  issRate: string;
  issRetained: boolean;
  irrfRetained: boolean;
  irrfRate: string | null;
  csrfRetained: boolean;
  pisRetainedRate: string | null;
  cofinsRetainedRate: string | null;
  csllRetainedRate: string | null;
  inssRetained: boolean;
  inssRate: string | null;
  isDefault: boolean;
};

function toNumeric4(value: number | undefined): string | null {
  return value === undefined ? null : value.toFixed(4);
}

function mapProfileInput(input: IssuerServiceProfileInput) {
  return {
    name: input.name,
    description: input.description,
    defaultDescription: input.defaultDescription ?? null,
    defaultCategoryId: input.defaultCategoryId ?? null,
    cnaeCode: input.cnaeCode,
    nationalServiceCode: input.nationalServiceCode,
    issRate: input.issRate.toFixed(4),
    issRetained: input.issRetained,
    tribIssqn: input.tribIssqn,
    issqnCst: input.ibsCbsCst,
    ibsCbsCst: input.ibsCbsCst,
    municipalTaxCode: input.municipalTaxCode ?? null,
    nbsCode: input.nbsCode ?? null,
    pTotTribSn: toNumeric4(input.pTotTribSn),
    pTotTribFed: toNumeric4(input.pTotTribFed),
    pTotTribEst: toNumeric4(input.pTotTribEst),
    pTotTribMun: toNumeric4(input.pTotTribMun),
    irrfRetained: input.irrfRetained,
    irrfRate: toNumeric4(input.irrfRate),
    csrfRetained: input.csrfRetained,
    pisRetainedRate: toNumeric4(input.pisRetainedRate),
    cofinsRetainedRate: toNumeric4(input.cofinsRetainedRate),
    csllRetainedRate: toNumeric4(input.csllRetainedRate),
    inssRetained: input.inssRetained,
    inssRate: toNumeric4(input.inssRate),
    pisCofinsCst: input.pisCofinsCst,
    emitOwnPisCofins: input.emitOwnPisCofins,
    cClassTrib: input.cClassTrib ?? null,
    cIndOp: input.cIndOp ?? null,
    cCredPres: input.cCredPres ?? null,
    pDifUf: toNumeric4(input.pDifUf),
    pDifMun: toNumeric4(input.pDifMun),
    pDifCbs: toNumeric4(input.pDifCbs),
    cstReg: input.cstReg ?? null,
    cClassTribReg: input.cClassTribReg ?? null,
    allowBcAdjustment: input.allowBcAdjustment,
    indDest: input.indDest ?? null,
    finNfse: input.finNfse ?? null,
    indFinal: input.indFinal ?? null,
    isDefault: input.isDefault,
  };
}

async function assertIssuerAccess(issuerId: string) {
  const issuer = await getIssuerById(issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }
  return issuer;
}

async function clearDefaultProfiles(issuerId: string, tx: DbTransaction) {
  await tx
    .update(issuerServiceProfiles)
    .set({ isDefault: false, updatedAt: new Date() })
    .where(eq(issuerServiceProfiles.issuerId, issuerId));
}

export async function listIssuerServiceProfiles(
  issuerId: string,
): Promise<IssuerServiceProfileListItem[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  await assertIssuerAccess(issuerId);

  const rows = await db
    .select({
      profile: issuerServiceProfiles,
      cnaeDescription: cnaeCodes.description,
    })
    .from(issuerServiceProfiles)
    .leftJoin(cnaeCodes, eq(issuerServiceProfiles.cnaeCode, cnaeCodes.code))
    .where(eq(issuerServiceProfiles.issuerId, issuerId))
    .orderBy(desc(issuerServiceProfiles.isDefault), desc(issuerServiceProfiles.createdAt));

  return rows.map((row) => ({
    ...row.profile,
    cnaeDescription: row.cnaeDescription,
  }));
}

export async function listCompanyIssuerServiceProfileOptions(): Promise<
  IssuerServiceProfileOption[]
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const companyIssuers = await db
    .select({ id: issuers.id })
    .from(issuers)
    .where(and(eq(issuers.companyId, ctx.companyId), eq(issuers.status, "active")));

  const issuerIds = companyIssuers.map((row) => row.id);
  if (issuerIds.length === 0) {
    return [];
  }

  return db
    .select({
      id: issuerServiceProfiles.id,
      issuerId: issuerServiceProfiles.issuerId,
      name: issuerServiceProfiles.name,
      defaultDescription: issuerServiceProfiles.defaultDescription,
      defaultCategoryId: issuerServiceProfiles.defaultCategoryId,
      cnaeCode: issuerServiceProfiles.cnaeCode,
      nationalServiceCode: issuerServiceProfiles.nationalServiceCode,
      issRate: issuerServiceProfiles.issRate,
      issRetained: issuerServiceProfiles.issRetained,
      irrfRetained: issuerServiceProfiles.irrfRetained,
      irrfRate: issuerServiceProfiles.irrfRate,
      csrfRetained: issuerServiceProfiles.csrfRetained,
      pisRetainedRate: issuerServiceProfiles.pisRetainedRate,
      cofinsRetainedRate: issuerServiceProfiles.cofinsRetainedRate,
      csllRetainedRate: issuerServiceProfiles.csllRetainedRate,
      inssRetained: issuerServiceProfiles.inssRetained,
      inssRate: issuerServiceProfiles.inssRate,
      isDefault: issuerServiceProfiles.isDefault,
    })
    .from(issuerServiceProfiles)
    .where(inArray(issuerServiceProfiles.issuerId, issuerIds))
    .orderBy(desc(issuerServiceProfiles.isDefault), asc(issuerServiceProfiles.name));
}

export async function getIssuerServiceProfileById(
  id: string,
): Promise<IssuerServiceProfileRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.issuerServiceProfiles.findFirst({
    where: eq(issuerServiceProfiles.id, id),
  });

  if (!row) {
    return null;
  }

  await assertIssuerAccess(row.issuerId);
  return row;
}

export type DefaultIssuerServiceProfileResolution =
  | { status: "ok"; profile: IssuerServiceProfileRecord }
  | { status: "none" }
  | { status: "ambiguous" };

export async function resolveDefaultIssuerServiceProfile(
  issuerId: string,
): Promise<DefaultIssuerServiceProfileResolution> {
  await assertIssuerAccess(issuerId);

  const rows = await db
    .select()
    .from(issuerServiceProfiles)
    .where(eq(issuerServiceProfiles.issuerId, issuerId))
    .orderBy(desc(issuerServiceProfiles.isDefault), asc(issuerServiceProfiles.createdAt))
    .limit(2);

  if (rows.length === 0) {
    return { status: "none" };
  }

  if (rows[0]!.isDefault || rows.length === 1) {
    return { status: "ok", profile: rows[0]! };
  }

  return { status: "ambiguous" };
}

export async function getDefaultIssuerServiceProfile(
  issuerId: string,
): Promise<IssuerServiceProfileRecord | null> {
  const resolved = await resolveDefaultIssuerServiceProfile(issuerId);
  return resolved.status === "ok" ? resolved.profile : null;
}

export async function createIssuerServiceProfile(
  issuerId: string,
  input: IssuerServiceProfileInput,
  existingTx?: DbTransaction,
): Promise<IssuerServiceProfileRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  if (!existingTx) {
    await assertIssuerAccess(issuerId);
  }

  const execute = async (tx: DbTransaction) => {
    let shouldBeDefault = input.isDefault;

    if (shouldBeDefault) {
      await clearDefaultProfiles(issuerId, tx);
    } else {
      const existingDefault = await tx.query.issuerServiceProfiles.findFirst({
        columns: { id: true },
        where: and(
          eq(issuerServiceProfiles.issuerId, issuerId),
          eq(issuerServiceProfiles.isDefault, true),
        ),
      });

      if (!existingDefault) {
        shouldBeDefault = true;
      }
    }

    const [row] = await tx
      .insert(issuerServiceProfiles)
      .values({
        issuerId,
        ...mapProfileInput({ ...input, isDefault: shouldBeDefault }),
      })
      .returning();

    return row!;
  };

  if (existingTx) {
    return execute(existingTx);
  }

  return db.transaction(execute);
}

export async function updateIssuerServiceProfile(
  id: string,
  input: IssuerServiceProfileInput,
): Promise<IssuerServiceProfileRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getIssuerServiceProfileById(id);
  if (!existing) {
    return null;
  }

  return db.transaction(async (tx) => {
    if (input.isDefault) {
      await clearDefaultProfiles(existing.issuerId, tx);
    }

    const [row] = await tx
      .update(issuerServiceProfiles)
      .set({
        ...mapProfileInput(input),
        updatedAt: new Date(),
      })
      .where(eq(issuerServiceProfiles.id, id))
      .returning();

    return row ?? null;
  });
}

export async function setDefaultIssuerServiceProfile(
  issuerId: string,
  profileId: string,
): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  await assertIssuerAccess(issuerId);

  const existing = await getIssuerServiceProfileById(profileId);
  if (!existing || existing.issuerId !== issuerId) {
    return false;
  }

  await db.transaction(async (tx) => {
    await clearDefaultProfiles(issuerId, tx);
    await tx
      .update(issuerServiceProfiles)
      .set({ isDefault: true, updatedAt: new Date() })
      .where(eq(issuerServiceProfiles.id, profileId));
  });

  return true;
}

export async function deleteIssuerServiceProfile(id: string): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const existing = await getIssuerServiceProfileById(id);
  if (!existing) {
    return false;
  }

  await db.delete(issuerServiceProfiles).where(eq(issuerServiceProfiles.id, id));
  return true;
}
