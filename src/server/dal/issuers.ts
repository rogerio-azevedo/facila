import "server-only";

import { and, asc, count, desc, eq, ilike, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";

import type {
  IssuerInput,
  IssuerListQuery,
  IssuerProxyConfigInput,
  IssuerUpdateInput,
} from "@/schemas/issuers";
import type { IssuerCertificateMode, IssuerProxyStatus } from "@/lib/issuer-proxy";
import { db, type DbTransaction } from "@/server/db";
import { cnaeCodes, issuerCnaes, issuers, municipalities } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type IssuerListItem = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  codMunicipioIbge: string;
  municipalityName: string;
  municipalityUf: string;
  taxRegime: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
  ibsCbsRegime: "regular" | "simples_inside" | "simples_outside" | "mei_exempt";
  environment: "homologacao" | "producao";
  status: "active" | "inactive";
  isDefault: boolean;
  certificateMode: IssuerCertificateMode;
  proxyIssuerId: string | null;
  proxyCertificateId: string | null;
  proxyIssuerName: string | null;
  proxyIssuerCnpj: string | null;
  proxyAuthorizationStatus: IssuerProxyStatus | null;
  proxyAuthorizationExpiresAt: Date | null;
  proxyCertificateExpiresAt: Date | null;
  delegatedCount: number;
  certificateExpiresAt: Date | null;
  certificateUploadedAt: Date | null;
  certificateSubjectCn: string | null;
};

export type IssuerOption = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  opSimpNac: string;
  taxRegime: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
  pisCofinsRegime: "none" | "cumulativo" | "nao_cumulativo";
  certificateMode: IssuerCertificateMode;
  proxyIssuerId: string | null;
  proxyCertificateId: string | null;
  proxyAuthorizationStatus: IssuerProxyStatus | null;
  proxyAuthorizationExpiresAt: Date | null;
  defaultBankAccountId: string | null;
  isDefault: boolean;
};

export type ProxyEligibleIssuerOption = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  environment: "homologacao" | "producao";
  certificateExpiresAt: Date | null;
  certificateUploadedAt: Date | null;
};

export type LinkedProxyIssuerSummary = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  status: "active" | "inactive";
  certificateMode: IssuerCertificateMode;
  hasCertificate: boolean;
  certificateExpiresAt: Date | null;
};

export type DelegatedIssuerSummary = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  taxRegime: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
  status: "active" | "inactive";
  proxyAuthorizationStatus: IssuerProxyStatus | null;
  proxyAuthorizationExpiresAt: Date | null;
};

export type IssuerListResult = {
  items: IssuerListItem[];
  total: number;
};

export type IssuerRecord = typeof issuers.$inferSelect;

export type IssuerCnaeRecord = typeof issuerCnaes.$inferSelect & {
  description: string | null;
};

export type IssuerDetail = IssuerRecord & {
  cnaes: IssuerCnaeRecord[];
  municipalityName: string;
  municipalityUf: string;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

function buildListWhere(companyId: string, query: IssuerListQuery) {
  const conditions = [eq(issuers.companyId, companyId)];

  if (query.taxRegime) {
    conditions.push(eq(issuers.taxRegime, query.taxRegime));
  }

  if (query.certificateMode) {
    conditions.push(eq(issuers.certificateMode, query.certificateMode));
  }

  if (query.proxyStatus) {
    conditions.push(eq(issuers.proxyAuthorizationStatus, query.proxyStatus));
  }

  if (query.q) {
    const documentDigits = query.q.replace(/\D/g, "");

    if (documentDigits) {
      conditions.push(
        or(
          ilike(issuers.legalName, `%${query.q}%`),
          ilike(issuers.tradeName, `%${query.q}%`),
          ilike(issuers.cnpj, `%${documentDigits}%`),
        )!,
      );
    } else {
      conditions.push(
        or(
          ilike(issuers.legalName, `%${query.q}%`),
          ilike(issuers.tradeName, `%${query.q}%`),
        )!,
      );
    }
  }

  return and(...conditions);
}

export function isDuplicateIssuerCnpjError(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as { code?: string }).code === "23505" &&
    error.message.includes("issuers_company_cnpj_idx")
  );
}

export async function listIssuers(query: IssuerListQuery): Promise<IssuerListResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const where = buildListWhere(ctx.companyId, query);
  const offset = (query.page - 1) * query.pageSize;

  const [rawItems, totalRow] = await Promise.all([
    db
      .select({
        id: issuers.id,
        legalName: issuers.legalName,
        tradeName: issuers.tradeName,
        cnpj: issuers.cnpj,
        codMunicipioIbge: issuers.codMunicipioIbge,
        municipalityName: municipalities.name,
        municipalityUf: municipalities.uf,
        taxRegime: issuers.taxRegime,
        ibsCbsRegime: issuers.ibsCbsRegime,
        environment: issuers.environment,
        status: issuers.status,
        isDefault: issuers.isDefault,
        certificateMode: issuers.certificateMode,
        proxyIssuerId: issuers.proxyIssuerId,
        proxyCertificateId: issuers.proxyCertificateId,
        proxyAuthorizationStatus: issuers.proxyAuthorizationStatus,
        proxyAuthorizationExpiresAt: issuers.proxyAuthorizationExpiresAt,
        certificateExpiresAt: issuers.certificateExpiresAt,
        certificateUploadedAt: issuers.certificateUploadedAt,
        certificateSubjectCn: issuers.certificateSubjectCn,
      })
      .from(issuers)
      .innerJoin(municipalities, eq(issuers.codMunicipioIbge, municipalities.ibgeCode))
      .where(where)
      .orderBy(desc(issuers.isDefault), desc(issuers.createdAt))
      .limit(query.pageSize)
      .offset(offset),
    db.select({ total: count() }).from(issuers).where(where),
  ]);

  const itemIds = rawItems.map((item) => item.id);
  const proxyIds = [
    ...new Set(rawItems.map((item) => item.proxyIssuerId).filter(Boolean) as string[]),
  ];

  const [proxyRows, delegatedCountRows] = await Promise.all([
    proxyIds.length > 0
      ? db
          .select({
            id: issuers.id,
            legalName: issuers.legalName,
            tradeName: issuers.tradeName,
            cnpj: issuers.cnpj,
            certificateExpiresAt: issuers.certificateExpiresAt,
          })
          .from(issuers)
          .where(and(eq(issuers.companyId, ctx.companyId), inArray(issuers.id, proxyIds)))
      : Promise.resolve([]),
    itemIds.length > 0
      ? db
          .select({
            proxyIssuerId: issuers.proxyIssuerId,
            total: count(),
          })
          .from(issuers)
          .where(
            and(
              eq(issuers.companyId, ctx.companyId),
              inArray(issuers.proxyIssuerId, itemIds),
            ),
          )
          .groupBy(issuers.proxyIssuerId)
      : Promise.resolve([]),
  ]);

  const proxyById = new Map(proxyRows.map((row) => [row.id, row] as const));
  const delegatedCountById = new Map(
    delegatedCountRows
      .filter((row) => row.proxyIssuerId !== null)
      .map((row) => [row.proxyIssuerId!, Number(row.total)] as const),
  );

  const items: IssuerListItem[] = rawItems.map((item) => {
    const proxy = item.proxyIssuerId ? proxyById.get(item.proxyIssuerId) : undefined;
    return {
      ...item,
      proxyIssuerName: proxy ? proxy.tradeName || proxy.legalName : null,
      proxyIssuerCnpj: proxy?.cnpj ?? null,
      proxyCertificateExpiresAt: proxy?.certificateExpiresAt ?? null,
      delegatedCount: delegatedCountById.get(item.id) ?? 0,
    };
  });

  return {
    items,
    total: totalRow[0]?.total ?? 0,
  };
}

export async function listIssuerOptions(): Promise<IssuerOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: issuers.id,
      legalName: issuers.legalName,
      tradeName: issuers.tradeName,
      cnpj: issuers.cnpj,
      opSimpNac: issuers.opSimpNac,
      taxRegime: issuers.taxRegime,
      pisCofinsRegime: issuers.pisCofinsRegime,
      certificateMode: issuers.certificateMode,
      proxyIssuerId: issuers.proxyIssuerId,
      proxyCertificateId: issuers.proxyCertificateId,
      proxyAuthorizationStatus: issuers.proxyAuthorizationStatus,
      proxyAuthorizationExpiresAt: issuers.proxyAuthorizationExpiresAt,
      defaultBankAccountId: issuers.defaultBankAccountId,
      isDefault: issuers.isDefault,
    })
    .from(issuers)
    .where(and(eq(issuers.companyId, ctx.companyId), eq(issuers.status, "active")))
    .orderBy(desc(issuers.isDefault), asc(issuers.legalName));
}

export async function listProxyEligibleIssuers(
  excludeIssuerId?: string,
): Promise<ProxyEligibleIssuerOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(issuers.companyId, ctx.companyId),
    eq(issuers.status, "active"),
    eq(issuers.certificateMode, "own_a1"),
    isNotNull(issuers.certificateFileKey),
    isNotNull(issuers.certificatePasswordCiphertext),
  ];

  if (excludeIssuerId) {
    conditions.push(ne(issuers.id, excludeIssuerId));
  }

  return db
    .select({
      id: issuers.id,
      legalName: issuers.legalName,
      tradeName: issuers.tradeName,
      cnpj: issuers.cnpj,
      environment: issuers.environment,
      certificateExpiresAt: issuers.certificateExpiresAt,
      certificateUploadedAt: issuers.certificateUploadedAt,
    })
    .from(issuers)
    .where(and(...conditions))
    .orderBy(desc(issuers.isDefault), asc(issuers.legalName));
}

export async function getLinkedProxyIssuerSummary(
  proxyIssuerId: string,
): Promise<LinkedProxyIssuerSummary | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.issuers.findFirst({
    columns: {
      id: true,
      legalName: true,
      tradeName: true,
      cnpj: true,
      status: true,
      certificateMode: true,
      certificateFileKey: true,
      certificatePasswordCiphertext: true,
      certificateExpiresAt: true,
    },
    where: and(eq(issuers.id, proxyIssuerId), eq(issuers.companyId, ctx.companyId)),
  });

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    legalName: row.legalName,
    tradeName: row.tradeName,
    cnpj: row.cnpj,
    status: row.status,
    certificateMode: row.certificateMode,
    hasCertificate: Boolean(row.certificateFileKey && row.certificatePasswordCiphertext),
    certificateExpiresAt: row.certificateExpiresAt,
  };
}

export async function listDelegatedIssuersByProxyId(
  proxyIssuerId: string,
): Promise<DelegatedIssuerSummary[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: issuers.id,
      legalName: issuers.legalName,
      tradeName: issuers.tradeName,
      cnpj: issuers.cnpj,
      taxRegime: issuers.taxRegime,
      status: issuers.status,
      proxyAuthorizationStatus: issuers.proxyAuthorizationStatus,
      proxyAuthorizationExpiresAt: issuers.proxyAuthorizationExpiresAt,
    })
    .from(issuers)
    .where(
      and(
        eq(issuers.companyId, ctx.companyId),
        eq(issuers.proxyIssuerId, proxyIssuerId),
      ),
    )
    .orderBy(asc(issuers.legalName));
}

export async function countDelegatedIssuersByProxyCertificateIds(
  proxyCertificateIds: string[],
): Promise<Map<string, number>> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  if (proxyCertificateIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .select({
      proxyCertificateId: issuers.proxyCertificateId,
      total: count(),
    })
    .from(issuers)
    .where(
      and(
        eq(issuers.companyId, ctx.companyId),
        inArray(issuers.proxyCertificateId, proxyCertificateIds),
      ),
    )
    .groupBy(issuers.proxyCertificateId);

  return new Map(
    rows
      .filter((row) => row.proxyCertificateId !== null)
      .map((row) => [row.proxyCertificateId!, Number(row.total)] as const),
  );
}

export async function countDelegatedIssuersByProxyCertificateId(
  proxyCertificateId: string,
): Promise<number> {
  const counts = await countDelegatedIssuersByProxyCertificateIds([proxyCertificateId]);
  return counts.get(proxyCertificateId) ?? 0;
}

export async function getIssuerByIdInternal(
  companyId: string,
  id: string,
): Promise<IssuerDetail | null> {
  const row = await db.query.issuers.findFirst({
    where: and(eq(issuers.id, id), eq(issuers.companyId, companyId)),
  });

  if (!row) {
    return null;
  }

  const [municipality, cnaes] = await Promise.all([
    db.query.municipalities.findFirst({
      where: eq(municipalities.ibgeCode, row.codMunicipioIbge),
    }),
    db
      .select({
        issuerId: issuerCnaes.issuerId,
        cnaeCode: issuerCnaes.cnaeCode,
        isPrimary: issuerCnaes.isPrimary,
        description: cnaeCodes.description,
      })
      .from(issuerCnaes)
      .leftJoin(cnaeCodes, eq(issuerCnaes.cnaeCode, cnaeCodes.code))
      .where(eq(issuerCnaes.issuerId, row.id)),
  ]);

  return {
    ...row,
    cnaes,
    municipalityName: municipality?.name ?? "",
    municipalityUf: municipality?.uf ?? "",
  };
}

export async function getIssuerById(id: string): Promise<IssuerDetail | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return getIssuerByIdInternal(ctx.companyId, id);
}

export type DefaultIssuerResolution =
  | { status: "ok"; issuer: IssuerRecord }
  | { status: "none" }
  | { status: "ambiguous" };

export async function resolveDefaultIssuer(): Promise<DefaultIssuerResolution> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select()
    .from(issuers)
    .where(and(eq(issuers.companyId, ctx.companyId), eq(issuers.status, "active")))
    .orderBy(desc(issuers.isDefault), asc(issuers.createdAt))
    .limit(2);

  if (rows.length === 0) {
    return { status: "none" };
  }

  if (rows[0]!.isDefault || rows.length === 1) {
    return { status: "ok", issuer: rows[0]! };
  }

  return { status: "ambiguous" };
}

export async function getDefaultIssuer(): Promise<IssuerRecord | null> {
  const resolved = await resolveDefaultIssuer();
  return resolved.status === "ok" ? resolved.issuer : null;
}

export async function hasDefaultIssuer(): Promise<boolean> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.issuers.findFirst({
    columns: { id: true },
    where: and(
      eq(issuers.companyId, ctx.companyId),
      eq(issuers.isDefault, true),
      eq(issuers.status, "active"),
    ),
  });

  return Boolean(row);
}

export async function ensureIssuerCnae(
  issuerId: string,
  cnaeCode: string,
  options: { isPrimary?: boolean } = {},
  tx?: DbTransaction,
) {
  const run = async (innerTx: DbTransaction) => {
    const existing = await innerTx.query.issuerCnaes.findFirst({
      where: and(eq(issuerCnaes.issuerId, issuerId), eq(issuerCnaes.cnaeCode, cnaeCode)),
    });

    if (!existing) {
      const [countRow] = await innerTx
        .select({ value: count() })
        .from(issuerCnaes)
        .where(eq(issuerCnaes.issuerId, issuerId));
      const isFirst = Number(countRow?.value ?? 0) === 0;

      await innerTx.insert(issuerCnaes).values({
        issuerId,
        cnaeCode,
        isPrimary: options.isPrimary ?? isFirst,
      });
    }

    if (options.isPrimary) {
      await innerTx
        .update(issuerCnaes)
        .set({ isPrimary: false })
        .where(eq(issuerCnaes.issuerId, issuerId));
      await innerTx
        .update(issuerCnaes)
        .set({ isPrimary: true })
        .where(and(eq(issuerCnaes.issuerId, issuerId), eq(issuerCnaes.cnaeCode, cnaeCode)));
    }
  };

  if (tx) {
    await run(tx);
    return;
  }

  await db.transaction(run);
}

async function syncIssuerCnaes(
  issuerId: string,
  cnaes: IssuerInput["cnaes"],
  tx: DbTransaction,
) {
  await tx.delete(issuerCnaes).where(eq(issuerCnaes.issuerId, issuerId));

  if (cnaes.length === 0) {
    return;
  }

  await tx.insert(issuerCnaes).values(
    cnaes.map((item) => ({
      issuerId,
      cnaeCode: item.code,
      isPrimary: item.isPrimary,
    })),
  );
}

async function clearOtherDefaultIssuers(companyId: string, exceptId: string, tx: DbTransaction) {
  await tx
    .update(issuers)
    .set({ isDefault: false, updatedAt: new Date() })
    .where(and(eq(issuers.companyId, companyId), sql`${issuers.id} <> ${exceptId}`));
}

async function assertValidProxyIssuer(
  companyId: string,
  issuerId: string | null,
  proxyIssuerId: string,
  tx: DbTransaction,
) {
  if (issuerId && proxyIssuerId === issuerId) {
    throw new Error("proxy-self-reference");
  }

  const proxy = await tx.query.issuers.findFirst({
    columns: {
      id: true,
      companyId: true,
      certificateMode: true,
      status: true,
    },
    where: and(eq(issuers.id, proxyIssuerId), eq(issuers.companyId, companyId)),
  });

  if (!proxy) {
    throw new Error("proxy-issuer-not-found");
  }

  if (proxy.certificateMode !== "own_a1") {
    throw new Error("proxy-chain-not-allowed");
  }
}

export async function createIssuer(
  input: IssuerInput,
  tx?: DbTransaction,
): Promise<IssuerRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const run = async (innerTx: DbTransaction) => {
    const certificateMode = input.certificateMode ?? "own_a1";
    const proxyIssuerId =
      certificateMode === "delegated_issuer" ? input.proxyIssuerId ?? null : null;
    const proxyCertificateId =
      certificateMode === "delegated_issuer" ? input.proxyCertificateId ?? null : null;

    if (certificateMode === "delegated_issuer") {
      if (proxyIssuerId && proxyCertificateId) {
        throw new Error("proxy-ambiguous-target");
      }
      if (!proxyIssuerId && !proxyCertificateId) {
        throw new Error("proxy-issuer-required");
      }
      if (proxyIssuerId) {
        await assertValidProxyIssuer(ctx.companyId, null, proxyIssuerId, innerTx);
      }
    }

    let shouldBeDefault = input.isDefault;

    if (!shouldBeDefault && input.status === "active") {
      const existingDefault = await innerTx.query.issuers.findFirst({
        columns: { id: true },
        where: and(
          eq(issuers.companyId, ctx.companyId),
          eq(issuers.isDefault, true),
          eq(issuers.status, "active"),
        ),
      });

      if (!existingDefault) {
        shouldBeDefault = true;
      }
    }

    if (shouldBeDefault) {
      await innerTx
        .update(issuers)
        .set({ isDefault: false, updatedAt: new Date() })
        .where(eq(issuers.companyId, ctx.companyId));
    }

    const [row] = await innerTx
      .insert(issuers)
      .values({
        companyId: ctx.companyId,
        legalName: input.legalName,
        tradeName: input.tradeName,
        cnpj: input.cnpj,
        municipalRegistration: input.municipalRegistration,
        stateRegistration: input.stateRegistration,
        codMunicipioIbge: input.codMunicipioIbge,
        email: input.email,
        phone: input.phone,
        opSimpNac: input.opSimpNac,
        taxRegime: input.taxRegime,
        pisCofinsRegime: input.pisCofinsRegime,
        ibsCbsRegime: input.ibsCbsRegime,
        regApTribSn: input.regApTribSn,
        regEspTrib: input.regEspTrib,
        incentivadorCultural: input.incentivadorCultural,
        dpsSeries: input.dpsSeries,
        nextDpsNumber: input.nextDpsNumber,
        environment: input.environment,
        certificateMode,
        proxyIssuerId,
        proxyCertificateId,
        proxyAuthorizationStatus: certificateMode === "delegated_issuer" ? "pending_grant" : null,
        defaultBankAccountId: input.defaultBankAccountId ?? null,
        status: input.status,
        isDefault: shouldBeDefault,
      })
      .returning();

    await syncIssuerCnaes(row!.id, input.cnaes, innerTx);
    return row!;
  };

  if (tx) {
    return run(tx);
  }

  return db.transaction(run);
}

export async function updateIssuer(
  id: string,
  input: IssuerUpdateInput,
  tx?: DbTransaction,
): Promise<IssuerRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const run = async (innerTx: DbTransaction) => {
    const existing = await innerTx.query.issuers.findFirst({
      where: and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)),
    });

    if (!existing) {
      return null;
    }

    if (input.isDefault) {
      await clearOtherDefaultIssuers(ctx.companyId, id, innerTx);
    }

    const [row] = await innerTx
      .update(issuers)
      .set({
        legalName: input.legalName,
        tradeName: input.tradeName,
        cnpj: input.cnpj,
        municipalRegistration: input.municipalRegistration,
        stateRegistration: input.stateRegistration,
        codMunicipioIbge: input.codMunicipioIbge,
        email: input.email,
        phone: input.phone,
        opSimpNac: input.opSimpNac,
        taxRegime: input.taxRegime,
        pisCofinsRegime: input.pisCofinsRegime,
        ibsCbsRegime: input.ibsCbsRegime,
        regApTribSn: input.regApTribSn,
        regEspTrib: input.regEspTrib,
        incentivadorCultural: input.incentivadorCultural,
        dpsSeries: input.dpsSeries,
        nextDpsNumber: input.nextDpsNumber,
        environment: input.environment,
        defaultBankAccountId: input.defaultBankAccountId ?? null,
        status: input.status,
        isDefault: input.isDefault,
        updatedAt: new Date(),
      })
      .where(eq(issuers.id, id))
      .returning();

    return row!;
  };

  if (tx) {
    return run(tx);
  }

  return db.transaction(run);
}

export async function updateIssuerProxyConfig(
  id: string,
  input: IssuerProxyConfigInput,
): Promise<IssuerRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const existing = await tx.query.issuers.findFirst({
      where: and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)),
    });

    if (!existing) {
      return null;
    }

    const now = new Date();

    if (input.certificateMode === "own_a1") {
      const [row] = await tx
        .update(issuers)
        .set({
          certificateMode: "own_a1",
          proxyIssuerId: null,
          proxyCertificateId: null,
          proxyAuthorizationStatus: null,
          proxyAuthorizationGrantedAt: null,
          proxyAuthorizationAcceptedAt: null,
          proxyAuthorizationExpiresAt: null,
          proxyAuthorizationVerifiedAt: null,
          proxyAuthorizationProtocol: null,
          proxyAuthorizationNotes: null,
          updatedAt: now,
        })
        .where(and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)))
        .returning();

      return row ?? null;
    }

    if (input.certificateMode === "delegated_issuer") {
      // Impede converter em delegado um emissor que já serve de procurador para outros emissores
      const [dependentRow] = await tx
        .select({ total: count() })
        .from(issuers)
        .where(and(eq(issuers.companyId, ctx.companyId), eq(issuers.proxyIssuerId, id)));

      if (Number(dependentRow?.total ?? 0) > 0) {
        throw new Error("issuer-has-delegated-dependents");
      }

      const nextProxyIssuerId = input.proxyIssuerId ?? null;
      const nextProxyCertificateId = input.proxyCertificateId ?? null;

      if (nextProxyIssuerId && nextProxyCertificateId) {
        throw new Error("proxy-ambiguous-target");
      }

      if (!nextProxyIssuerId && !nextProxyCertificateId) {
        throw new Error("proxy-issuer-required");
      }

      if (nextProxyIssuerId) {
        await assertValidProxyIssuer(ctx.companyId, id, nextProxyIssuerId, tx);
      }

      const proxyChanged =
        existing.proxyIssuerId !== nextProxyIssuerId ||
        existing.proxyCertificateId !== nextProxyCertificateId;
      const nextStatus: IssuerProxyStatus =
        input.proxyAuthorizationStatus ??
        (proxyChanged ? "pending_grant" : existing.proxyAuthorizationStatus ?? "pending_grant");

      const grantedAt =
        proxyChanged && nextStatus === "pending_grant"
          ? null
          : nextStatus === "pending_acceptance" || nextStatus === "active"
            ? existing.proxyAuthorizationGrantedAt ?? now
            : existing.proxyAuthorizationGrantedAt;

      const acceptedAt =
        proxyChanged && nextStatus !== "active"
          ? null
          : nextStatus === "active"
            ? existing.proxyAuthorizationAcceptedAt ?? now
            : nextStatus === "pending_grant" || nextStatus === "pending_acceptance"
              ? null
              : existing.proxyAuthorizationAcceptedAt;

      const [row] = await tx
        .update(issuers)
        .set({
          certificateMode: "delegated_issuer",
          proxyIssuerId: nextProxyIssuerId,
          proxyCertificateId: nextProxyCertificateId,
          proxyAuthorizationStatus: nextStatus,
          proxyAuthorizationGrantedAt: grantedAt,
          proxyAuthorizationAcceptedAt: acceptedAt,
          proxyAuthorizationExpiresAt:
            input.proxyAuthorizationExpiresAt !== undefined
              ? input.proxyAuthorizationExpiresAt
              : proxyChanged
                ? null
                : existing.proxyAuthorizationExpiresAt,
          proxyAuthorizationVerifiedAt: proxyChanged ? null : existing.proxyAuthorizationVerifiedAt,
          proxyAuthorizationProtocol:
            input.proxyAuthorizationProtocol !== undefined
              ? input.proxyAuthorizationProtocol
              : existing.proxyAuthorizationProtocol,
          proxyAuthorizationNotes:
            input.proxyAuthorizationNotes !== undefined
              ? input.proxyAuthorizationNotes
              : existing.proxyAuthorizationNotes,
          updatedAt: now,
        })
        .where(and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)))
        .returning();

      return row ?? null;
    }

    throw new Error("platform-proxy-not-configured");
  });
}

export async function markIssuerProxyVerifiedInternal(
  companyId: string,
  issuerId: string,
): Promise<void> {
  await db
    .update(issuers)
    .set({
      proxyAuthorizationVerifiedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(issuers.id, issuerId), eq(issuers.companyId, companyId)));
}

export async function clearProxyReferencesForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx
    .update(issuers)
    .set({
      certificateMode: "own_a1",
      proxyIssuerId: null,
      proxyCertificateId: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(issuers.companyId, companyId),
        or(isNotNull(issuers.proxyIssuerId), isNotNull(issuers.proxyCertificateId)),
      ),
    );
}

export async function updateIssuerCertificateMeta(
  id: string,
  meta: {
    certificateFileKey: string;
    certificateFileName: string;
    certificateUploadedAt: Date;
    certificateExpiresAt: Date;
    certificateSubjectCn: string;
    certificatePasswordCiphertext: string;
  },
): Promise<IssuerRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .update(issuers)
    .set({
      ...meta,
      updatedAt: new Date(),
    })
    .where(and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function clearIssuerCertificate(id: string): Promise<IssuerRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .update(issuers)
    .set({
      certificateFileKey: null,
      certificateFileName: null,
      certificateUploadedAt: null,
      certificateExpiresAt: null,
      certificateSubjectCn: null,
      certificatePasswordCiphertext: null,
      updatedAt: new Date(),
    })
    .where(and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function reserveNextDpsNumber(issuerId: string, tx?: DbTransaction): Promise<number> {
  const database = dbOrTx(tx);

  const result = await database.execute<{ next_dps_number: number }>(sql`
    UPDATE issuers
    SET next_dps_number = next_dps_number + 1
    WHERE id = ${issuerId}
    RETURNING (next_dps_number - 1) AS next_dps_number
  `);

  const row = result[0] as { next_dps_number: number } | undefined;

  if (!row) {
    throw new Error("issuer-not-found");
  }

  return Number(row.next_dps_number);
}

export async function releaseReservedDpsNumber(
  issuerId: string,
  reservedNumber: number,
  tx?: DbTransaction,
): Promise<void> {
  const database = dbOrTx(tx);

  await database.execute(sql`
    UPDATE issuers
    SET next_dps_number = next_dps_number - 1
    WHERE id = ${issuerId}
      AND next_dps_number = ${reservedNumber + 1}
  `);
}

export async function updateIssuerEnvironment(
  id: string,
  environment: "homologacao" | "producao",
): Promise<IssuerRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .update(issuers)
    .set({ environment, updatedAt: new Date() })
    .where(and(eq(issuers.id, id), eq(issuers.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function listIssuersExpiringCertificates(
  withinDays = 30,
): Promise<
  Array<{
    id: string;
    legalName: string;
    certificateExpiresAt: Date | null;
    delegatedCount: number;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + withinDays);

  const rows = await db
    .select({
      id: issuers.id,
      legalName: issuers.legalName,
      certificateExpiresAt: issuers.certificateExpiresAt,
    })
    .from(issuers)
    .where(
      and(
        eq(issuers.companyId, ctx.companyId),
        eq(issuers.certificateMode, "own_a1"),
        isNotNull(issuers.certificateExpiresAt),
        lte(issuers.certificateExpiresAt, limitDate),
      ),
    );

  if (rows.length === 0) {
    return [];
  }

  const counts = await db
    .select({
      proxyIssuerId: issuers.proxyIssuerId,
      total: count(),
    })
    .from(issuers)
    .where(
      and(
        eq(issuers.companyId, ctx.companyId),
        inArray(
          issuers.proxyIssuerId,
          rows.map((r) => r.id),
        ),
      ),
    )
    .groupBy(issuers.proxyIssuerId);

  const countMap = new Map(
    counts
      .filter((c) => c.proxyIssuerId !== null)
      .map((c) => [c.proxyIssuerId!, Number(c.total)] as const),
  );

  return rows.map((row) => ({
    ...row,
    delegatedCount: countMap.get(row.id) ?? 0,
  }));
}

export async function listIssuersProxyAlerts(withinDays = 30): Promise<
  Array<{
    id: string;
    legalName: string;
    proxyAuthorizationStatus: IssuerProxyStatus | null;
    proxyAuthorizationExpiresAt: Date | null;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + withinDays);

  return db
    .select({
      id: issuers.id,
      legalName: issuers.legalName,
      proxyAuthorizationStatus: issuers.proxyAuthorizationStatus,
      proxyAuthorizationExpiresAt: issuers.proxyAuthorizationExpiresAt,
    })
    .from(issuers)
    .where(
      and(
        eq(issuers.companyId, ctx.companyId),
        eq(issuers.status, "active"),
        eq(issuers.certificateMode, "delegated_issuer"),
        or(
          ne(issuers.proxyAuthorizationStatus, "active"),
          and(
            isNotNull(issuers.proxyAuthorizationExpiresAt),
            lte(issuers.proxyAuthorizationExpiresAt, limitDate),
          ),
        ),
      ),
    )
    .orderBy(asc(issuers.legalName));
}

export async function countIssuersForCompanyInternal(companyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(issuers)
    .where(eq(issuers.companyId, companyId));

  return Number(row?.total ?? 0);
}
