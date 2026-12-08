import "server-only";

import {
  JustificativaCancelamento,
  NetworkError,
  OpcaoSimplesNacional,
  ReceitaRejectionError,
  RegimeApuracaoSimplesNacional,
  RegimeEspecialTributacao,
  ServerError,
  TimeoutError,
  TipoAmbienteDps,
  TipoRetISSQN,
  TipoTribISSQN,
  TooManyRequestsError,
  UnreadableAuthorizedNfseError,
  createDefaultRetryPolicy,
  parseNfseXml,
  pendingEmissionId,
  type BuildDpsParams,
  type NFSe,
} from "open-nfse";

import {
  buildDanfseStorageFilename,
  generateModernDanfse,
} from "@/server/nfse/danfse-generator";

import {
  getPrimaryAddressForClient,
  getPrimaryAddressForIssuer,
} from "@/server/dal/addresses";
import { getAccountReceivableById } from "@/server/dal/accounts-receivable";
import { getClientById } from "@/server/dal/clients";
import { getContractById } from "@/server/dal/contracts";
import {
  getIssuerServiceProfileById,
  resolveDefaultIssuerServiceProfile,
} from "@/server/dal/issuer-service-profiles";
import {
  getIssuerById,
  getIssuerByIdInternal,
  markIssuerProxyVerifiedInternal,
  releaseReservedDpsNumber,
  reserveNextDpsNumber,
  resolveDefaultIssuer,
} from "@/server/dal/issuers";
import { getMunicipalityByIbge } from "@/server/dal/municipalities";
import {
  buildPersistFailedReason,
  createServiceInvoice,
  deleteServiceInvoice,
  getServiceInvoiceById,
  listServiceInvoicesByAccountReceivable,
  parsePersistFailedReason,
  updateServiceInvoice,
  type ServiceInvoiceRecord,
} from "@/server/dal/service-invoices";
import { db } from "@/server/db";
import { accountsReceivable, serviceInvoices } from "@/server/db/schema";
import { requireCompanyContext } from "@/server/dal/context";
import { buildNfseClient } from "@/server/nfse/client";
import { resolveSigningCertificateForEmission } from "@/server/nfse/certificate-provider";
import { resolveNfseLayout } from "@/server/nfse/layout";
import { PostgresRetryStore } from "@/server/nfse/retry-store";
import { uploadNfseFile } from "@/server/storage/r2-certificates";
import { canEmitNfseByStatus } from "@/lib/account-receivable-nfse-eligibility";
import { formatReceitaRejectionError } from "@/lib/format-receita-rejection";
import { resolveEmissionNbsCode } from "@/lib/format-nbs";
import { enrichDelegatedSefinError } from "@/lib/issuer-proxy";
import {
  normalizeNfseCep,
  normalizeNfseDocument,
  normalizeNfseFone,
  resolveEmissionCompetenceDate,
} from "@/lib/nfse-normalize";
import {
  buildPendingEmissionEntry,
  buildPersistFailedPayload,
  classifyEmissionFailure,
} from "@/lib/nfse-reconcile-helpers";
import { calculateEmissionTaxes } from "@/lib/nfse-tax-calculator";
import { parsePercent } from "@/lib/parse-percent";
import {
  toXsdMunicipalTaxCode,
} from "@/lib/normalize-municipal-tax-code";
import { buildIbsCbsFromProfileNt009 } from "@/server/nfse/build-ibs-cbs";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { IssuerServiceProfileRecord } from "@/server/dal/issuer-service-profiles";
import { cancelLinkedInterBoletoForAccount } from "@/server/inter/boleto";
import {
  prepareSignedDpsWithProfile,
  transmitPreparedDps,
  type PreparedSignedDps,
} from "@/server/nfse/emit-dps-with-profile";

function mapOpSimpNac(value: string): OpcaoSimplesNacional {
  switch (value) {
    case "2":
      return OpcaoSimplesNacional.Mei;
    case "3":
      return OpcaoSimplesNacional.MeEpp;
    default:
      return OpcaoSimplesNacional.NaoOptante;
  }
}

/**
 * Percentual aproximado de tributos federais (IBPT / Lei 12.741/2012) usado como
 * referência para prestadores Não Optantes pelo Simples Nacional (Regime Normal),
 * exigido pela regra E0713 da NFS-e Nacional (`pTotTrib`).
 */
const DEFAULT_NON_OPTANT_FEDERAL_TAX_PERCENT = 13.45;

function mapRegApTribSn(value: string | null | undefined): RegimeApuracaoSimplesNacional | undefined {
  if (!value) return undefined;
  switch (value) {
    case "2":
      return RegimeApuracaoSimplesNacional.FederalPeloSNMunicipalFora;
    case "3":
      return RegimeApuracaoSimplesNacional.FederalEMunicipalFora;
    default:
      return RegimeApuracaoSimplesNacional.FederalEMunicipalPeloSN;
  }
}

function buildTotTribValores(
  opSimpNac: string,
  issRate: number,
  profile: {
    pTotTribSn: string | null;
    pTotTribFed: string | null;
    pTotTribEst: string | null;
    pTotTribMun: string | null;
  },
): Pick<BuildDpsParams["valores"], "pTotTribSN" | "pTotTrib"> {
  const pTotTribSn = parsePercent(profile.pTotTribSn);

  if (opSimpNac === "3" && pTotTribSn !== undefined) {
    return { pTotTribSN: pTotTribSn };
  }

  if (opSimpNac === "1") {
    const pTotTribFed = parsePercent(profile.pTotTribFed) ?? DEFAULT_NON_OPTANT_FEDERAL_TAX_PERCENT;
    const pTotTribEst = parsePercent(profile.pTotTribEst) ?? 0;
    const pTotTribMun =
      parsePercent(profile.pTotTribMun) ??
      (Number.isFinite(issRate) && issRate >= 0 ? issRate : 0);

    return {
      pTotTrib: {
        pTotTribFed,
        pTotTribEst,
        pTotTribMun,
      },
    };
  }

  // MEI (opSimpNac = "2"): open-nfse aplica indTotTrib = "0" automaticamente.
  return {};
}

function resolveTribIssqn(
  profileTribIssqn: string | null | undefined,
  cTribNac: string,
  layout: "nt004" | "nt009",
): TipoTribISSQN {
  const digits = cTribNac.replace(/\D/g, "");
  // E0532: 99.01.01 (nt004) e todo 99.XX.XX (nt009) não têm incidência de ISSQN → tribISSQN = 4.
  if (
    (layout === "nt004" && digits === "990101") ||
    (layout === "nt009" && digits.startsWith("99"))
  ) {
    return TipoTribISSQN.NaoIncidencia;
  }

  switch (profileTribIssqn) {
    case "2":
      return TipoTribISSQN.Imunidade;
    case "3":
      return TipoTribISSQN.ExportacaoServico;
    case "4":
      return TipoTribISSQN.NaoIncidencia;
    default:
      return TipoTribISSQN.OperacaoTributavel;
  }
}

function toFixedOrNull(value: number | undefined | null, decimals = 2): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return value.toFixed(decimals);
}

function extractAuthorizedFiscalSnapshot(nfse: NFSe) {
  const inf = nfse.infNFSe;
  const dps = inf.DPS.infDPS;
  const valores = inf.valores;
  const dpsValores = dps.valores;
  const tribFed = dpsValores.trib.tribFed;
  const isIssRetained = dpsValores.trib.tribMun.tpRetISSQN !== TipoRetISSQN.NaoRetido;

  const ibsCbsNfse = (
    inf as {
      IBSCBS?: {
        valores?: { vBC?: number };
        totCIBS?: {
          gIBS?: {
            gIBSUFTot?: { vIBSUF?: number; vDifUF?: number };
            gIBSMunTot?: { vIBSMun?: number; vDifMun?: number };
            gIBSCredPres?: { vCredPresIBS?: number };
          };
          gCBS?: {
            vCBS?: number;
            vDifCBS?: number;
            gCBSCredPres?: { vCredPresCBS?: number };
          };
        };
      };
    }
  ).IBSCBS;

  const ibsCbsDps = (
    dps as {
      IBSCBS?: {
        cIndOp?: string;
        valores?: {
          trib?: {
            CST?: string;
            cClassTrib?: string;
            gIBSCBS?: { CST?: string; cClassTrib?: string };
          };
        };
      };
    }
  ).IBSCBS;

  const vDifTotal =
    (ibsCbsNfse?.totCIBS?.gIBS?.gIBSUFTot?.vDifUF ?? 0) +
    (ibsCbsNfse?.totCIBS?.gIBS?.gIBSMunTot?.vDifMun ?? 0) +
    (ibsCbsNfse?.totCIBS?.gCBS?.vDifCBS ?? 0);

  return {
    layout: nfse.layout,
    vServ: toFixedOrNull(dpsValores.vServPrest.vServ, 2),
    vBcIss: toFixedOrNull(valores.vBC, 2),
    pAliqIss: toFixedOrNull(valores.pAliqAplic ?? dpsValores.trib.tribMun.pAliq, 4),
    vIss: toFixedOrNull(valores.vISSQN, 2),
    vRetIss: isIssRetained ? toFixedOrNull(valores.vISSQN, 2) : toFixedOrNull(0, 2),
    vRetIrrf: toFixedOrNull(tribFed?.vRetIRRF, 2),
    vRetCsll: toFixedOrNull(tribFed?.vRetCSLL, 2),
    vRetCp: toFixedOrNull(tribFed?.vRetCP, 2),
    vLiq: toFixedOrNull(valores.vLiq, 2),
    vBcIbsCbs: toFixedOrNull(ibsCbsNfse?.valores?.vBC, 2),
    vIbsUf: toFixedOrNull(ibsCbsNfse?.totCIBS?.gIBS?.gIBSUFTot?.vIBSUF, 2),
    vIbsMun: toFixedOrNull(ibsCbsNfse?.totCIBS?.gIBS?.gIBSMunTot?.vIBSMun, 2),
    vCbs: toFixedOrNull(ibsCbsNfse?.totCIBS?.gCBS?.vCBS, 2),
    vCredPresIbs: toFixedOrNull(ibsCbsNfse?.totCIBS?.gIBS?.gIBSCredPres?.vCredPresIBS, 2),
    vCredPresCbs: toFixedOrNull(ibsCbsNfse?.totCIBS?.gCBS?.gCBSCredPres?.vCredPresCBS, 2),
    vDifIbsCbs: vDifTotal > 0 ? toFixedOrNull(vDifTotal, 2) : null,
    ibsCbsCst:
      ibsCbsDps?.valores?.trib?.CST ?? ibsCbsDps?.valores?.trib?.gIBSCBS?.CST ?? null,
    cClassTrib:
      ibsCbsDps?.valores?.trib?.cClassTrib ??
      ibsCbsDps?.valores?.trib?.gIBSCBS?.cClassTrib ??
      null,
    cIndOp: ibsCbsDps?.cIndOp ?? null,
    withheldTotal: toFixedOrNull(valores.vTotalRet, 2),
  };
}

/**
 * Para Não Optante (opSimpNac = "1"):
 * - Município ATIVO no Sistema Nacional → omitir `aliqIss` (E0617 proíbe informar pAliq; a SEFIN aplica a alíquota municipal parametrizada).
 * - Município NÃO ativo no Sistema Nacional → informar `issRate` (E0619 exige pAliq).
 */
async function resolveNonOptantAliqIss(
  nfseClient: ReturnType<typeof buildNfseClient>,
  codMunicipioIbge: string,
  issRate: number,
): Promise<number | undefined> {
  try {
    const convenio = await nfseClient.consultarConvenio(codMunicipioIbge);
    const params = convenio.parametrosConvenio;

    if (
      params &&
      params.aderenteAmbienteNacional === "0" &&
      params.aderenteEmissorNacional === "0"
    ) {
      return issRate;
    }

    return undefined;
  } catch {
    return undefined;
  }
}

function validateIssuerForEmission(issuer: {
  opSimpNac: string;
  regApTribSn: string | null;
  certificateMode: "own_a1" | "delegated_issuer" | "platform_proxy";
  certificateFileKey: string | null;
  certificatePasswordCiphertext: string | null;
}) {
  if (
    issuer.certificateMode === "own_a1" &&
    (!issuer.certificateFileKey || !issuer.certificatePasswordCiphertext)
  ) {
    throw new Error("certificate-not-configured");
  }

  if (issuer.opSimpNac === "3" && !issuer.regApTribSn) {
    throw new Error(
      "Configure o regime de apuração do Simples Nacional (regApTribSN) no emissor antes de emitir.",
    );
  }
}

function validateServiceProfileForEmission(
  issuer: { opSimpNac: string },
  profile: { name: string; pTotTribSn: string | null },
) {
  if (issuer.opSimpNac !== "3") {
    return;
  }

  if (parsePercent(profile.pTotTribSn) === undefined) {
    throw new Error(
      `Configure o % total de tributos SN (pTotTribSN) na tributação "${profile.name}" antes de emitir.`,
    );
  }
}

async function resolveIssuerForEmission(
  input: { issuerId?: string },
  account: { issuerId: string | null },
) {
  if (input.issuerId) {
    const explicitIssuer = await getIssuerById(input.issuerId);
    if (!explicitIssuer) {
      throw new Error("issuer-not-found");
    }
    if (explicitIssuer.status !== "active") {
      throw new Error("issuer-inactive");
    }
    return explicitIssuer;
  }

  if (account.issuerId) {
    const accountIssuer = await getIssuerById(account.issuerId);
    if (accountIssuer?.status === "active") {
      return accountIssuer;
    }
  }

  const resolved = await resolveDefaultIssuer();
  if (resolved.status === "ambiguous") {
    throw new Error("default-issuer-not-configured");
  }
  if (resolved.status === "none") {
    throw new Error("issuer-not-found");
  }

  return resolved.issuer;
}

async function resolveServiceProfileForEmission(
  issuerId: string,
  input: { issuerServiceProfileId?: string },
  account: { issuerServiceProfileId: string | null },
): Promise<IssuerServiceProfileRecord> {
  if (input.issuerServiceProfileId) {
    const profile = await getIssuerServiceProfileById(input.issuerServiceProfileId);
    if (profile?.issuerId === issuerId) {
      return profile;
    }
  }

  if (account.issuerServiceProfileId) {
    const profile = await getIssuerServiceProfileById(account.issuerServiceProfileId);
    if (profile?.issuerId === issuerId) {
      return profile;
    }
  }

  const resolved = await resolveDefaultIssuerServiceProfile(issuerId);
  if (resolved.status === "ambiguous") {
    throw new Error("default-service-profile-not-configured");
  }
  if (resolved.status === "none") {
    throw new Error("service-profile-not-found");
  }

  return resolved.profile;
}

const ISSNET_DPS_CONSUMED_REJECTION_CODES = new Set(["E0014"]);

function isIssnetDpsNumberConsumed(error: ReceitaRejectionError): boolean {
  return error.mensagens.some((mensagem) =>
    ISSNET_DPS_CONSUMED_REJECTION_CODES.has(mensagem.codigo),
  );
}

function shouldReleaseReservedDps(
  error: unknown,
  hasAuthorizedPayload: boolean,
  usesIssnet: boolean,
) {
  if (hasAuthorizedPayload) {
    return false;
  }

  if (error instanceof ReceitaRejectionError) {
    // ISSNet: rejeição sem NFS-e gerada não avança o sequencial municipal —
    // liberar o nDPS reservado (mesmo comportamento do MeuIOT), salvo E0014.
    if (usesIssnet && !isIssnetDpsNumberConsumed(error)) {
      return true;
    }

    // SEFIN nacional: rejeição consome o nDPS.
    return false;
  }

  // Falha após envio ou ambígua — não recicla o sequencial (pode ter sido autorizada).
  if (
    error instanceof NetworkError ||
    error instanceof TimeoutError ||
    error instanceof TooManyRequestsError ||
    error instanceof ServerError
  ) {
    return false;
  }

  // Erros locais (validação, bundling, certificado, etc.) — devolve o número reservado.
  return true;
}

function firstNonEmptyText(
  ...values: Array<string | null | undefined>
): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) {
      return trimmed;
    }
  }

  return undefined;
}

function mapRegEspTrib(value: string): RegimeEspecialTributacao {
  const map: Record<string, RegimeEspecialTributacao> = {
    "0": RegimeEspecialTributacao.Nenhum,
    "1": RegimeEspecialTributacao.AtoCooperado,
    "2": RegimeEspecialTributacao.Estimativa,
    "3": RegimeEspecialTributacao.MicroempresaMunicipal,
    "4": RegimeEspecialTributacao.NotarioRegistrador,
    "5": RegimeEspecialTributacao.ProfissionalAutonomo,
    "6": RegimeEspecialTributacao.SociedadeProfissionais,
    "9": RegimeEspecialTributacao.Outros,
  };

  return map[value] ?? RegimeEspecialTributacao.Nenhum;
}

async function resolveTomadorMunicipalityLabel(nfse: NFSe): Promise<string | undefined> {
  const localidade = nfse.infNFSe.DPS.infDPS.toma?.end?.localidade;
  if (!localidade || !("endNac" in localidade) || !localidade.endNac.cMun) {
    return undefined;
  }

  const municipality = await getMunicipalityByIbge(localidade.endNac.cMun);
  return municipality ? `${municipality.name} - ${municipality.uf}` : undefined;
}

export async function persistAuthorizedInvoice(params: {
  companyId: string;
  serviceInvoiceId: string;
  accountReceivableId: string;
  issuerId: string;
  issuerServiceProfileId?: string | null;
  issuerMunicipalRegistration?: string | null;
  environment: "homologacao" | "producao";
  accessKey: string;
  dpsId?: string | null;
  dpsXml?: string;
  nfseXml: string;
  nfse: NFSe;
}) {
  const tomadorMunicipalityLabel = await resolveTomadorMunicipalityLabel(params.nfse);
  const danfseBuffer = await generateModernDanfse(params.nfse, {
    ambiente: params.environment,
    emitMunicipalRegistration: params.issuerMunicipalRegistration ?? undefined,
    tomadorMunicipalityLabel,
  });

  const [dpsXmlKey, nfseXmlKey, danfseKey] = await Promise.all([
    params.dpsXml
      ? uploadNfseFile({
          companyId: params.companyId,
          serviceInvoiceId: params.serviceInvoiceId,
          kind: "dps",
          filename: "dps.xml",
          body: params.dpsXml,
          contentType: "application/xml",
        })
      : Promise.resolve(null),
    uploadNfseFile({
      companyId: params.companyId,
      serviceInvoiceId: params.serviceInvoiceId,
      kind: "nfse",
      filename: "nfse.xml",
      body: params.nfseXml,
      contentType: "application/xml",
    }),
    uploadNfseFile({
      companyId: params.companyId,
      serviceInvoiceId: params.serviceInvoiceId,
      kind: "danfse",
      filename: buildDanfseStorageFilename(false),
      body: danfseBuffer,
      contentType: "application/pdf",
    }),
  ]);

  const snapshot = extractAuthorizedFiscalSnapshot(params.nfse);

  await db.transaction(async (tx) => {
    await updateServiceInvoice(
      params.serviceInvoiceId,
      {
        status: "authorized",
        ...(params.dpsId ? { dpsId: params.dpsId } : {}),
        layout: snapshot.layout,
        accessKey: params.accessKey,
        dpsXmlKey,
        nfseXmlKey,
        danfseKey,
        vServ: snapshot.vServ,
        vBcIss: snapshot.vBcIss,
        pAliqIss: snapshot.pAliqIss,
        vIss: snapshot.vIss,
        vRetIss: snapshot.vRetIss,
        vRetIrrf: snapshot.vRetIrrf,
        vRetCsll: snapshot.vRetCsll,
        vRetCp: snapshot.vRetCp,
        vLiq: snapshot.vLiq,
        vBcIbsCbs: snapshot.vBcIbsCbs,
        vIbsUf: snapshot.vIbsUf,
        vIbsMun: snapshot.vIbsMun,
        vCbs: snapshot.vCbs,
        vCredPresIbs: snapshot.vCredPresIbs,
        vCredPresCbs: snapshot.vCredPresCbs,
        vDifIbsCbs: snapshot.vDifIbsCbs,
        ibsCbsCst: snapshot.ibsCbsCst,
        cClassTrib: snapshot.cClassTrib,
        cIndOp: snapshot.cIndOp,
        authorizedAt: new Date(),
        rejectionReason: null,
      },
      tx,
    );

    await tx
      .update(accountsReceivable)
      .set({
        issuerId: params.issuerId,
        ...(params.issuerServiceProfileId !== undefined
          ? { issuerServiceProfileId: params.issuerServiceProfileId }
          : {}),
        activeServiceInvoiceId: params.serviceInvoiceId,
        withheldTotal: snapshot.withheldTotal,
        nfseStatus: "authorized",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, params.accountReceivableId));
  });
}

export async function recoverPersistFailedEmissionInternal(
  failedInvoice: ServiceInvoiceRecord,
  options?: { internal?: boolean },
): Promise<string | null> {
  const persistData = parsePersistFailedReason(failedInvoice.rejectionReason);
  if (!persistData) {
    return null;
  }

  const accessKey = String(persistData.chaveAcesso ?? failedInvoice.accessKey ?? "");
  let nfseXml = typeof persistData.xmlNfse === "string" ? persistData.xmlNfse : "";
  const issuerId = String(persistData.issuerId ?? failedInvoice.issuerId);
  const issuerServiceProfileId =
    typeof persistData.issuerServiceProfileId === "string" &&
    persistData.issuerServiceProfileId.length > 0
      ? persistData.issuerServiceProfileId
      : failedInvoice.issuerServiceProfileId;
  const environment =
    (persistData.environment as "homologacao" | "producao" | undefined) ??
    failedInvoice.environment;

  if (!accessKey || !issuerId) {
    throw new Error("persist-failed-incomplete");
  }

  const issuer = await getIssuerByIdInternal(failedInvoice.companyId, issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }

  let nfse: NFSe;
  if (nfseXml) {
    nfse = parseNfseXml(nfseXml);
  } else {
    // Ex.: UnreadableAuthorizedNfseError salvou apenas chaveAcesso — busca XML autorizado na Sefin
    const resolvedSigning = await resolveSigningCertificateForEmission(issuer, {
      internal: options?.internal,
      requireActiveProxy: false,
    });
    const client = buildNfseClient(
      { ...issuer, environment },
      {
        certificateProvider: resolvedSigning.certificateProvider,
        serviceInvoiceId: failedInvoice.id,
        internal: options?.internal,
      },
    );
    try {
      const fetched = await client.fetchByChave(accessKey);
      nfseXml = fetched.xmlNfse;
      nfse = fetched.nfse;
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  const dpsXml =
    typeof persistData.dpsXml === "string" && persistData.dpsXml.length > 0
      ? persistData.dpsXml
      : undefined;
  const idDps =
    typeof persistData.idDps === "string" && persistData.idDps.length > 0
      ? persistData.idDps
      : failedInvoice.dpsId;

  await persistAuthorizedInvoice({
    companyId: failedInvoice.companyId,
    serviceInvoiceId: failedInvoice.id,
    accountReceivableId: failedInvoice.accountReceivableId,
    issuerId,
    issuerServiceProfileId,
    issuerMunicipalRegistration: issuer.municipalRegistration,
    environment,
    accessKey,
    dpsId: idDps,
    nfseXml,
    nfse,
    dpsXml,
  });

  return failedInvoice.id;
}

export async function recoverPersistFailedEmission(accountReceivableId: string) {
  const account = await getAccountReceivableById(accountReceivableId);
  if (!account) {
    throw new Error("account-not-found");
  }

  const invoices = await listServiceInvoicesByAccountReceivable(accountReceivableId);
  const failedInvoice = invoices.find((invoice) =>
    parsePersistFailedReason(invoice.rejectionReason),
  );

  if (!failedInvoice) {
    return null;
  }

  return recoverPersistFailedEmissionInternal(failedInvoice, { internal: false });
}

export async function emitServiceInvoiceForAccountReceivable(input: {
  accountReceivableId: string;
  issuerId?: string;
  issuerServiceProfileId?: string;
}) {
  const ctx = await requireCompanyContext();
  const account = await getAccountReceivableById(input.accountReceivableId);

  if (!account) {
    throw new Error("account-not-found");
  }

  if (account.status !== "pending" && account.status !== "partially_paid") {
    throw new Error("account-not-pending");
  }

  if (!canEmitNfseByStatus(account.status, account.nfseStatus)) {
    if (account.nfseStatus === "authorized") {
      throw new Error("nfse-already-issued");
    }

    if (account.nfseStatus === "pending") {
      throw new Error("nfse-emission-in-progress");
    }

    throw new Error("nfse-not-eligible");
  }

  const existingInvoices = await listServiceInvoicesByAccountReceivable(input.accountReceivableId);
  const persistFailedInvoice = existingInvoices.find((invoice) =>
    parsePersistFailedReason(invoice.rejectionReason),
  );

  if (persistFailedInvoice) {
    const recoveredId = await recoverPersistFailedEmissionInternal(persistFailedInvoice, {
      internal: false,
    });
    if (recoveredId) {
      const recoveredInvoice = await getServiceInvoiceById(recoveredId);

      return {
        serviceInvoiceId: recoveredId,
        recovered: true as const,
        dpsNumber: recoveredInvoice?.dpsNumber,
        accessKey: recoveredInvoice?.accessKey ?? undefined,
      };
    }
  }

  const existingPendingOrRetry = existingInvoices.find(
    (invoice) => invoice.status === "pending" || invoice.status === "pending_retry",
  );
  if (existingPendingOrRetry) {
    throw new Error("nfse-emission-in-progress");
  }

  const linkedContract = account.contractId
    ? await getContractById(account.contractId)
    : null;

  const issuer = await resolveIssuerForEmission(input, {
    issuerId: account.issuerId ?? linkedContract?.issuerId ?? null,
  });

  validateIssuerForEmission(issuer);

  const profile = await resolveServiceProfileForEmission(issuer.id, input, {
    issuerServiceProfileId:
      account.issuerServiceProfileId ?? linkedContract?.issuerServiceProfileId ?? null,
  });

  validateServiceProfileForEmission(issuer, profile);

  const [clientRecord, clientAddress, issuerAddress, issuerDetail] = await Promise.all([
    getClientById(account.clientId),
    getPrimaryAddressForClient(account.clientId),
    getPrimaryAddressForIssuer(issuer.id),
    getIssuerById(issuer.id),
  ]);

  if (!clientRecord) {
    throw new Error("client-not-found");
  }

  const tomadorDocument = normalizeNfseDocument(clientRecord.document);
  if (!tomadorDocument) {
    throw new Error("client-document-invalid");
  }

  if (!issuerAddress) {
    throw new Error("issuer-address-not-found");
  }

  if (!issuerDetail) {
    throw new Error("issuer-not-found");
  }

  const resolvedSigning = await resolveSigningCertificateForEmission(issuerDetail, {
    internal: false,
    requireActiveProxy: true,
  });
  const { isDelegated } = resolvedSigning;

  const layout = resolveNfseLayout(issuer.environment);

  // Lock pessimista (FOR UPDATE) na conta a receber para impedir emissões duplicadas em cliques concorrentes
  const { dpsNumber, invoice } = await db.transaction(async (tx) => {
    const lockedRows = await tx.execute<{
      id: string;
      status: "pending" | "partially_paid" | "paid" | "canceled";
      nfse_status: "none" | "pending" | "authorized" | "rejected" | "error" | "canceled";
    }>(sql`
      SELECT id, status, nfse_status
      FROM accounts_receivable
      WHERE id = ${account.id}
        AND company_id = ${ctx.companyId}
      FOR UPDATE
    `);

    const lockedAccount = lockedRows[0];
    if (!lockedAccount) {
      throw new Error("account-not-found");
    }

    if (lockedAccount.status !== "pending" && lockedAccount.status !== "partially_paid") {
      throw new Error("account-not-pending");
    }

    if (!canEmitNfseByStatus(lockedAccount.status, lockedAccount.nfse_status)) {
      if (lockedAccount.nfse_status === "authorized") {
        throw new Error("nfse-already-issued");
      }
      if (lockedAccount.nfse_status === "pending") {
        throw new Error("nfse-emission-in-progress");
      }
      throw new Error("nfse-not-eligible");
    }

    const blockingInvoice = await tx.query.serviceInvoices.findFirst({
      columns: { id: true, status: true },
      where: and(
        eq(serviceInvoices.companyId, ctx.companyId),
        eq(serviceInvoices.accountReceivableId, account.id),
        inArray(serviceInvoices.status, ["pending", "pending_retry", "authorized"]),
      ),
    });

    if (blockingInvoice) {
      if (blockingInvoice.status === "authorized") {
        throw new Error("nfse-already-issued");
      }
      throw new Error("nfse-emission-in-progress");
    }

    const reservedDpsNumber = await reserveNextDpsNumber(issuer.id, tx);

    const createdInvoice = await createServiceInvoice(
      {
        companyId: ctx.companyId,
        issuerId: issuer.id,
        signedByIssuerId: resolvedSigning.signedByIssuerId,
        signedByProxyCertificateId: resolvedSigning.signedByProxyCertificateId,
        emittedByUserId: ctx.userId,
        accountReceivableId: account.id,
        issuerServiceProfileId: profile.id,
        dpsSeries: issuer.dpsSeries,
        dpsNumber: reservedDpsNumber,
        environment: issuer.environment,
        layout,
      },
      tx,
    );

    await tx
      .update(accountsReceivable)
      .set({
        issuerId: issuer.id,
        issuerServiceProfileId: profile.id,
        activeServiceInvoiceId: createdInvoice.id,
        nfseStatus: "pending",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, account.id));

    return {
      dpsNumber: reservedDpsNumber,
      invoice: createdInvoice,
    };
  });

  const retryStore = new PostgresRetryStore({
    companyId: ctx.companyId,
    issuerId: issuer.id,
    environment: issuer.environment,
    serviceInvoiceId: invoice.id,
  });

  const nfseClient = buildNfseClient(issuerDetail, {
    certificateProvider: resolvedSigning.certificateProvider,
    serviceInvoiceId: invoice.id,
    retryStore,
  });
  const amount = Number(account.amount);
  const unconditionalDiscount = Number(account.unconditionalDiscount ?? 0);
  const issRate = Number(profile.issRate);
  // E0313: MEI não pode informar código de tributação municipal (cTribMun).
  const municipalTaxCode =
    issuer.opSimpNac === "2" ? undefined : toXsdMunicipalTaxCode(profile.municipalTaxCode);
  const nbsCode = resolveEmissionNbsCode(profile.nbsCode, profile.nationalServiceCode);
  const tribIssqn = resolveTribIssqn(profile.tribIssqn, profile.nationalServiceCode, layout);
  const isIssqnTaxable = tribIssqn === TipoTribISSQN.OperacaoTributavel;

  const taxBreakdown = calculateEmissionTaxes({
    vServ: amount,
    unconditionalDiscount,
    issuer: {
      opSimpNac: issuer.opSimpNac,
      taxRegime: issuer.taxRegime,
      pisCofinsRegime: issuer.pisCofinsRegime,
    },
    profile,
    client: {
      personType: clientRecord.personType,
      taxRegime: clientRecord.taxRegime,
      governmentEntityType: clientRecord.governmentEntityType,
    },
    contractOverrides: linkedContract
      ? {
          issRetainedOverride: linkedContract.issRetainedOverride,
          irrfRetainedOverride: linkedContract.irrfRetainedOverride,
          csrfRetainedOverride: linkedContract.csrfRetainedOverride,
          inssRetainedOverride: linkedContract.inssRetainedOverride,
        }
      : null,
  });

  // E0580: não pode haver retenção de ISS com tribISSQN 2/3/4 (imunidade/exportação/não incidência).
  const effectiveIssRetained = isIssqnTaxable && taxBreakdown.issRetained;

  const totTribValores = buildTotTribValores(issuer.opSimpNac, issRate, profile);

  const isSimplesNacSemRetencao =
    issuer.opSimpNac === "3" &&
    (!issuer.regApTribSn || issuer.regApTribSn === "1") &&
    !effectiveIssRetained;
  // E0600 (MEI), E0602 (não tributável), E0625 (ME/EPP sem retenção) e E0617 (Não Optante em município ativo): omitir aliqIss (<pAliq>).
  const aliqIss = !isIssqnTaxable
    ? undefined
    : issuer.opSimpNac === "1"
      ? await resolveNonOptantAliqIss(nfseClient, issuer.codMunicipioIbge, issRate)
      : issuer.opSimpNac === "2" || isSimplesNacSemRetencao
        ? undefined
        : issRate;

  // Envia <IM> quando cadastrada no emissor (exigida em produção por municípios com base CNC — E0116).
  // Se o ambiente/município rejeitar com E0120 (sem base CNC, comum em homologação), reenvia sem <IM>.
  const inscricaoMunicipal =
    issuer.municipalRegistration?.replace(/[^a-zA-Z0-9]/g, "").slice(0, 15) || undefined;

  // MEI (opSimpNac = "2" / ibsCbsRegime = "mei_exempt") é dispensado do grupo IBS/CBS na NT 009/2026 (LC 214/2025).
  const isMeiExempt = issuer.opSimpNac === "2" || issuer.ibsCbsRegime === "mei_exempt";
  const ibsCbs =
    layout === "nt009" && nbsCode && !isMeiExempt
      ? buildIbsCbsFromProfileNt009(profile, {
          cTribNac: profile.nationalServiceCode,
          client: {
            personType: clientRecord.personType,
            taxRegime: clientRecord.taxRegime,
            governmentEntityType: clientRecord.governmentEntityType,
          },
        })
      : undefined;

  const tomadorEndereco = clientAddress
    ? {
        codMunicipio:
          clientAddress.codMunicipioIbge ??
          normalizeNfseCep(clientAddress.postalCode)?.slice(0, 7) ??
          "",
        cep: normalizeNfseCep(clientAddress.postalCode) ?? clientAddress.postalCode,
        logradouro: clientAddress.street,
        numero: clientAddress.number,
        bairro: clientAddress.neighborhood,
        complemento: clientAddress.complement ?? undefined,
      }
    : undefined;

  const tomador =
    clientRecord.personType === "organization"
      ? {
          documento: { CNPJ: tomadorDocument },
          nome: clientRecord.legalName ?? clientRecord.name,
          email: clientRecord.email ?? undefined,
          fone: normalizeNfseFone(clientRecord.phone),
          endereco: tomadorEndereco,
        }
      : {
          documento: { CPF: tomadorDocument },
          nome: clientRecord.name,
          email: clientRecord.email ?? undefined,
          fone: normalizeNfseFone(clientRecord.phone),
          endereco: tomadorEndereco,
        };

  let activePrepared: PreparedSignedDps | null = null;
  let hasSentToSefin = false;
  let nfseResult: Awaited<ReturnType<typeof transmitPreparedDps>> | null = null;

  try {
    // Recua 30s em dhEmi para absorver pequenas diferenças de relógio entre servidor e Sefin Nacional (evita E0008).
    const dhEmi = new Date(Date.now() - 30_000);

    const buildParams = {
      layout,
      emitente: {
        cnpj: issuer.cnpj,
        codMunicipio: issuer.codMunicipioIbge,
        inscricaoMunicipal,
        email: issuer.email ?? undefined,
        fone: normalizeNfseFone(issuer.phone),
        regime: {
          opSimpNac: mapOpSimpNac(issuer.opSimpNac),
          regEspTrib: mapRegEspTrib(issuer.regEspTrib),
          // E0162: regApTribSN só pode ser informado para ME/EPP (opSimpNac = "3").
          regApTribSN:
            issuer.opSimpNac === "3" ? mapRegApTribSn(issuer.regApTribSn) : undefined,
        },
      },
      serie: issuer.dpsSeries,
      nDPS: String(dpsNumber),
      tpAmb:
        issuer.environment === "producao"
          ? TipoAmbienteDps.Producao
          : TipoAmbienteDps.Homologacao,
      dhEmi,
      dCompet: resolveEmissionCompetenceDate(account.competenceDate, dhEmi),
      servico: {
        cTribNac: profile.nationalServiceCode,
        ...(nbsCode ? { cNBS: nbsCode } : {}),
        descricao:
          firstNonEmptyText(
            account.description,
            profile.description,
            profile.name,
          ) ?? "Serviço prestado",
        codMunicipioPrestacao: account.serviceLocationIbge ?? issuer.codMunicipioIbge,
        ...(municipalTaxCode ? { cTribMun: municipalTaxCode } : {}),
      },
      valores: {
        vServ: amount,
        ...(aliqIss !== undefined ? { aliqIss } : {}),
        tribISSQN: tribIssqn,
        tpRetISSQN: effectiveIssRetained
          ? TipoRetISSQN.RetidoPeloTomador
          : TipoRetISSQN.NaoRetido,
        ...totTribValores,
      },
      tomador,
      ...(ibsCbs ? { ibsCbs } : {}),
    } as BuildDpsParams;

    // Write-ahead signing: valida, assina e persiste idDps + XML assinado ANTES do POST na Sefin
    activePrepared = await prepareSignedDpsWithProfile(nfseClient, buildParams, {
      tribFed: taxBreakdown.tribFed,
      unconditionalDiscount: taxBreakdown.unconditionalDiscount,
    });

    await updateServiceInvoice(invoice.id, { dpsId: activePrepared.idDps });
    await retryStore.save(
      buildPendingEmissionEntry({
        idDps: activePrepared.idDps,
        layout,
        emitenteCnpj: issuer.cnpj,
        serie: issuer.dpsSeries,
        nDPS: String(dpsNumber),
        xmlAssinado: activePrepared.xmlDpsAssinado,
      }),
    );

    try {
      hasSentToSefin = true;
      nfseResult = await transmitPreparedDps(nfseClient, activePrepared.dps);
    } catch (emitError) {
      if (emitError instanceof ReceitaRejectionError) {
        console.warn("[nfse-emit] Rejeição Sefin (tentativa 1):", {
          environment: issuer.environment,
          layout,
          dpsNumber,
          cnpj: issuer.cnpj,
          inscricaoMunicipal: inscricaoMunicipal ?? null,
          mensagens: emitError.mensagens,
        });
      }

      const isE0120 =
        inscricaoMunicipal !== undefined &&
        emitError instanceof ReceitaRejectionError &&
        emitError.mensagens.some((item) => item.codigo === "E0120");

      if (!isE0120) {
        throw emitError;
      }

      const retryBuildParams = {
        ...buildParams,
        emitente: {
          ...buildParams.emitente,
          inscricaoMunicipal: undefined,
        },
      } as BuildDpsParams;

      activePrepared = await prepareSignedDpsWithProfile(nfseClient, retryBuildParams, {
        tribFed: taxBreakdown.tribFed,
        unconditionalDiscount: taxBreakdown.unconditionalDiscount,
      });

      await retryStore.save(
        buildPendingEmissionEntry({
          idDps: activePrepared.idDps,
          layout,
          emitenteCnpj: issuer.cnpj,
          serie: issuer.dpsSeries,
          nDPS: String(dpsNumber),
          xmlAssinado: activePrepared.xmlDpsAssinado,
        }),
      );

      try {
        nfseResult = await transmitPreparedDps(nfseClient, activePrepared.dps);
      } catch (retryError) {
        if (retryError instanceof ReceitaRejectionError) {
          console.warn("[nfse-emit] Rejeição Sefin (tentativa 2 sem IM):", {
            environment: issuer.environment,
            layout,
            dpsNumber,
            cnpj: issuer.cnpj,
            mensagens: retryError.mensagens,
          });

          const isE0116 = retryError.mensagens.some((item) => item.codigo === "E0116");
          if (isE0116) {
            throw new Error(
              `A Inscrição Municipal cadastrada ("${inscricaoMunicipal}") foi rejeitada pelo CNC NFS-e (${formatReceitaRejectionError(emitError)}), e o município exige IM obrigatória (E0116). Confira o número exato da IM no Portal Nacional da NFS-e (atenção a dígito verificador, traço ou zeros à esquerda) e atualize o emissor.`,
            );
          }
        }

        throw retryError;
      }
    }
  } catch (error) {
    const failureKind = classifyEmissionFailure(error, hasSentToSefin);

    if (failureKind === "authorized_unreadable" && error instanceof UnreadableAuthorizedNfseError) {
      if (activePrepared) {
        await retryStore.delete(pendingEmissionId(activePrepared.idDps)).catch(() => undefined);
      }

      const persistPayload = buildPersistFailedPayload({
        chaveAcesso: error.chaveAcesso,
        xmlNfse: error.xmlNfse,
        dpsXml: activePrepared?.xmlDpsAssinado,
        idDps: error.idDps ?? activePrepared?.idDps,
        nDPS: dpsNumber,
        issuerId: issuer.id,
        issuerServiceProfileId: profile.id,
        dpsSeries: issuer.dpsSeries,
        environment: issuer.environment,
      });

      await db
        .update(accountsReceivable)
        .set({
          nfseStatus: "error",
          updatedAt: new Date(),
        })
        .where(eq(accountsReceivable.id, account.id));

      await updateServiceInvoice(invoice.id, {
        status: "error",
        accessKey: error.chaveAcesso,
        rejectionReason: buildPersistFailedReason(persistPayload),
      });

      throw new Error("persist-failed");
    }

    if (failureKind === "transient" && activePrepared) {
      const retryPolicy = createDefaultRetryPolicy();
      const now = new Date();
      const errObj = error instanceof Error ? error : new Error(String(error));
      const notBefore = retryPolicy.computeNotBefore(errObj, now, {
        attempt: 1,
        firstAttemptAt: now,
      });

      await retryStore.save(
        buildPendingEmissionEntry({
          idDps: activePrepared.idDps,
          layout,
          emitenteCnpj: issuer.cnpj,
          serie: issuer.dpsSeries,
          nDPS: String(dpsNumber),
          xmlAssinado: activePrepared.xmlDpsAssinado,
          now,
          notBefore,
          error: {
            message: errObj.message,
            errorName: errObj.name,
            transient: true,
          },
        }),
      );

      await updateServiceInvoice(invoice.id, {
        status: "pending_retry",
        dpsId: activePrepared.idDps,
        rejectionReason:
          "A Sefin Nacional não respondeu a tempo (instabilidade temporária). A nota aguarda confirmação automática — clique em \"Conferir na Sefin\" antes de tentar emitir novamente.",
      });

      // Mantém accounts_receivable em nfseStatus = "pending" + activeServiceInvoiceId = invoice.id
      // para bloquear emissão duplicada enquanto a Sefin não confirma ou rejeita.
      return {
        serviceInvoiceId: invoice.id,
        retryPending: true as const,
        dpsNumber: invoice.dpsNumber,
      };
    }

    if (activePrepared) {
      await retryStore.delete(pendingEmissionId(activePrepared.idDps)).catch(() => undefined);
    }

    const releasedDps =
      failureKind === "local_pre_send" && shouldReleaseReservedDps(error, false, false);

    if (releasedDps) {
      await releaseReservedDpsNumber(issuer.id, dpsNumber);

      // Falha local antes da transmissão (ex.: validação ou certificado): remove o rascunho pendente
      // para não poluir a lista de Notas Fiscais com tentativas que nunca chegaram à Sefin.
      await db.transaction(async (tx) => {
        await tx
          .update(accountsReceivable)
          .set({
            nfseStatus: "none",
            activeServiceInvoiceId: null,
            updatedAt: new Date(),
          })
          .where(eq(accountsReceivable.id, account.id));

        await deleteServiceInvoice(invoice.id, tx);
      });

      throw error;
    }

    const rawMessage =
      error instanceof ReceitaRejectionError
        ? formatReceitaRejectionError(error)
        : error instanceof Error
          ? error.message
          : "Erro desconhecido";
    const message = enrichDelegatedSefinError(rawMessage, {
      isDelegated,
      proxyLegalName: resolvedSigning.signerDisplayName,
      environment: issuer.environment,
    });

    await updateServiceInvoice(invoice.id, {
      status: "rejected",
      rejectionReason: message,
    });

    await db
      .update(accountsReceivable)
      .set({
        nfseStatus: "rejected",
        activeServiceInvoiceId: null,
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, account.id));

    if (isDelegated && message !== rawMessage) {
      throw new Error(message);
    }

    throw error;
  } finally {
    await nfseClient.close().catch(() => undefined);
  }

  // A Sefin JÁ autorizou a NFS-e! Remove o pendente de retry e persiste em bloco separado
  // para que falhas de R2/PDF/DB JAMAIS deletem a nota nem liberem o nDPS.
  if (activePrepared) {
    await retryStore.delete(pendingEmissionId(activePrepared.idDps)).catch(() => undefined);
  }

  if (isDelegated) {
    await markIssuerProxyVerifiedInternal(ctx.companyId, issuer.id).catch(() => undefined);
  }

  try {
    await persistAuthorizedInvoice({
      companyId: ctx.companyId,
      serviceInvoiceId: invoice.id,
      accountReceivableId: account.id,
      issuerId: issuer.id,
      issuerServiceProfileId: profile.id,
      issuerMunicipalRegistration: issuer.municipalRegistration,
      environment: issuer.environment,
      accessKey: nfseResult.chaveAcesso,
      dpsId: activePrepared?.idDps ?? null,
      dpsXml: activePrepared?.xmlDpsAssinado,
      nfseXml: nfseResult.xmlNfse,
      nfse: nfseResult.nfse,
    });
  } catch (persistError) {
    console.error("[nfse-emit] NFS-e autorizada pela Sefin, mas falha ao persistir localmente:", {
      serviceInvoiceId: invoice.id,
      chaveAcesso: nfseResult.chaveAcesso,
      error: persistError instanceof Error ? persistError.message : String(persistError),
    });

    const persistPayload = buildPersistFailedPayload({
      chaveAcesso: nfseResult.chaveAcesso,
      xmlNfse: nfseResult.xmlNfse,
      dpsXml: activePrepared?.xmlDpsAssinado,
      idDps: activePrepared?.idDps,
      nDPS: dpsNumber,
      issuerId: issuer.id,
      issuerServiceProfileId: profile.id,
      dpsSeries: issuer.dpsSeries,
      environment: issuer.environment,
    });

    await db
      .update(accountsReceivable)
      .set({
        nfseStatus: "error",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, account.id));

    await updateServiceInvoice(invoice.id, {
      status: "error",
      accessKey: nfseResult.chaveAcesso,
      rejectionReason: buildPersistFailedReason(persistPayload),
    });

    throw new Error("persist-failed");
  }

  return {
    serviceInvoiceId: invoice.id,
    authorized: true as const,
    dpsNumber: invoice.dpsNumber,
    accessKey: nfseResult.chaveAcesso,
  };
}

export async function cancelServiceInvoice(input: {
  serviceInvoiceId: string;
  reason: string;
}) {
  const invoice = await getServiceInvoiceById(input.serviceInvoiceId);

  if (!invoice) {
    throw new Error("service-invoice-not-found");
  }

  if (invoice.status !== "authorized" || !invoice.accessKey) {
    throw new Error("service-invoice-not-cancelable");
  }

  const issuer = await getIssuerById(invoice.issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }

  const resolvedSigning = await resolveSigningCertificateForEmission(issuer, {
    internal: false,
    requireActiveProxy: true,
  });
  const { isDelegated } = resolvedSigning;

  const client = buildNfseClient(
    {
      ...issuer,
      environment: invoice.environment,
    },
    {
      certificateProvider: resolvedSigning.certificateProvider,
      serviceInvoiceId: invoice.id,
    },
  );
  let result;
  try {
    result = await client.cancelar({
      chaveAcesso: invoice.accessKey,
      autor: { CNPJ: issuer.cnpj },
      cMotivo: JustificativaCancelamento.Outros,
      xMotivo: input.reason,
      dhEvento: new Date(Date.now() - 10_000),
    });
  } catch (error) {
    if (isDelegated) {
      const rawMessage =
        error instanceof ReceitaRejectionError
          ? formatReceitaRejectionError(error)
          : error instanceof Error
            ? error.message
            : "Erro desconhecido";
      const enriched = enrichDelegatedSefinError(rawMessage, {
        isDelegated: true,
        proxyLegalName: resolvedSigning.signerDisplayName,
        environment: invoice.environment,
      });
      if (enriched !== rawMessage) {
        throw new Error(enriched);
      }
    }
    throw error;
  } finally {
    await client.close().catch(() => undefined);
  }

  if (result.status === "retry_pending") {
    throw new Error("cancel-retry-pending");
  }

  await db.transaction(async (tx) => {
    await updateServiceInvoice(
      invoice.id,
      {
        status: "canceled",
        canceledAt: new Date(),
        cancelReason: input.reason,
      },
      tx,
    );

    await tx
      .update(accountsReceivable)
      .set({
        nfseStatus: "canceled",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, invoice.accountReceivableId));
  });

  // Cancelamento coordenado: se houver boleto Inter vinculado em aberto, cancela no banco
  let boletoNotice: string | undefined;
  try {
    const boletoCancel = await cancelLinkedInterBoletoForAccount(
      invoice.companyId,
      invoice.accountReceivableId,
    );
    boletoNotice = boletoCancel.notice;
  } catch {
    boletoNotice =
      "A NFS-e foi cancelada, mas houve falha ao cancelar automaticamente a cobrança Inter vinculada.";
  }

  return { success: true as const, boletoNotice };
}

export async function updateIssuerProductionEnvironment(issuerId: string) {
  const issuer = await getIssuerById(issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }

  if (issuer.environment === "producao") {
    return issuer;
  }

  const { updateIssuerEnvironment } = await import("@/server/dal/issuers");
  return updateIssuerEnvironment(issuerId, "producao");
}
