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
  parseNfseXml,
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
} from "@/server/dal/service-invoices";
import { db } from "@/server/db";
import { accountsReceivable } from "@/server/db/schema";
import { requireCompanyContext } from "@/server/dal/context";
import { buildNfseClient } from "@/server/nfse/client";
import { resolveNfseLayout } from "@/server/nfse/layout";
import { uploadNfseFile } from "@/server/storage/r2-certificates";
import { canEmitNfseByStatus } from "@/lib/account-receivable-nfse-eligibility";
import { formatReceitaRejectionError } from "@/lib/format-receita-rejection";
import { resolveEmissionNbsCode } from "@/lib/format-nbs";
import {
  normalizeNfseCep,
  normalizeNfseDocument,
  normalizeNfseFone,
  resolveEmissionCompetenceDate,
} from "@/lib/nfse-normalize";
import { calculateEmissionTaxes } from "@/lib/nfse-tax-calculator";
import { parsePercent } from "@/lib/parse-percent";
import {
  toXsdMunicipalTaxCode,
} from "@/lib/normalize-municipal-tax-code";
import { buildIbsCbsFromProfileNt009 } from "@/server/nfse/build-ibs-cbs";
import { eq } from "drizzle-orm";
import type { IssuerServiceProfileRecord } from "@/server/dal/issuer-service-profiles";
import { cancelLinkedInterBoletoForAccount } from "@/server/inter/boleto";
import { emitDpsWithProfile } from "@/server/nfse/emit-dps-with-profile";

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
  certificateFileKey: string | null;
  certificatePasswordCiphertext: string | null;
}) {
  if (!issuer.certificateFileKey || !issuer.certificatePasswordCiphertext) {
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

async function linkAccountReceivableToInvoice(params: {
  accountReceivableId: string;
  issuerId: string;
  issuerServiceProfileId: string;
  serviceInvoiceId: string;
  nfseStatus: "pending" | "authorized" | "rejected" | "error" | "canceled";
}) {
  await db
    .update(accountsReceivable)
    .set({
      issuerId: params.issuerId,
      issuerServiceProfileId: params.issuerServiceProfileId,
      activeServiceInvoiceId: params.serviceInvoiceId,
      nfseStatus: params.nfseStatus,
      updatedAt: new Date(),
    })
    .where(eq(accountsReceivable.id, params.accountReceivableId));
}

async function resolveTomadorMunicipalityLabel(nfse: NFSe): Promise<string | undefined> {
  const localidade = nfse.infNFSe.DPS.infDPS.toma?.end?.localidade;
  if (!localidade || !("endNac" in localidade) || !localidade.endNac.cMun) {
    return undefined;
  }

  const municipality = await getMunicipalityByIbge(localidade.endNac.cMun);
  return municipality ? `${municipality.name} - ${municipality.uf}` : undefined;
}

async function persistAuthorizedInvoice(params: {
  companyId: string;
  serviceInvoiceId: string;
  accountReceivableId: string;
  issuerId: string;
  issuerServiceProfileId: string;
  issuerMunicipalRegistration?: string | null;
  environment: "homologacao" | "producao";
  accessKey: string;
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
        issuerServiceProfileId: params.issuerServiceProfileId,
        activeServiceInvoiceId: params.serviceInvoiceId,
        withheldTotal: snapshot.withheldTotal,
        nfseStatus: "authorized",
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, params.accountReceivableId));
  });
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

  const persistData = parsePersistFailedReason(failedInvoice?.rejectionReason);
  if (!persistData) {
    return null;
  }

  const accessKey = String(persistData.chaveAcesso ?? "");
  const nfseXml = String(persistData.xmlNfse ?? "");
  const issuerId = String(persistData.issuerId ?? account.issuerId ?? "");
  const issuerServiceProfileId = String(
    persistData.issuerServiceProfileId ?? account.issuerServiceProfileId ?? "",
  );
  const dpsSeries = String(persistData.dpsSeries ?? "1");
  const dpsNumber = Number(persistData.nDPS ?? persistData.dpsNumber ?? 0);
  const environment =
    (persistData.environment as "homologacao" | "producao" | undefined) ?? "homologacao";

  if (!accessKey || !nfseXml || !issuerId || !issuerServiceProfileId || !dpsNumber) {
    throw new Error("persist-failed-incomplete");
  }

  const ctx = await requireCompanyContext();
  const invoice =
    failedInvoice ??
    (await createServiceInvoice({
      companyId: ctx.companyId,
      issuerId,
      accountReceivableId,
      issuerServiceProfileId,
      dpsSeries,
      dpsNumber,
      environment,
    }));

  const nfse = parseNfseXml(nfseXml);

  await persistAuthorizedInvoice({
    companyId: ctx.companyId,
    serviceInvoiceId: invoice.id,
    accountReceivableId,
    issuerId,
    issuerServiceProfileId,
    environment,
    accessKey,
    nfseXml,
    nfse,
    dpsXml: String(persistData.dpsXml ?? ""),
  });

  return invoice.id;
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

  if (account.status !== "pending") {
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

  const persistFailedInvoice = (
    await listServiceInvoicesByAccountReceivable(input.accountReceivableId)
  ).find((invoice) => parsePersistFailedReason(invoice.rejectionReason));

  if (persistFailedInvoice) {
    const recoveredId = await recoverPersistFailedEmission(input.accountReceivableId);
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

  const [clientRecord, clientAddress, issuerAddress] = await Promise.all([
    getClientById(account.clientId),
    getPrimaryAddressForClient(account.clientId),
    getPrimaryAddressForIssuer(issuer.id),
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

  const layout = resolveNfseLayout(issuer.environment);
  const dpsNumber = await reserveNextDpsNumber(issuer.id);

  const invoice = await createServiceInvoice({
    companyId: ctx.companyId,
    issuerId: issuer.id,
    accountReceivableId: account.id,
    issuerServiceProfileId: profile.id,
    dpsSeries: issuer.dpsSeries,
    dpsNumber,
    environment: issuer.environment,
    layout,
  });

  await linkAccountReceivableToInvoice({
    accountReceivableId: account.id,
    issuerId: issuer.id,
    issuerServiceProfileId: profile.id,
    serviceInvoiceId: invoice.id,
    nfseStatus: "pending",
  });

  const issuerDetail = await getIssuerById(issuer.id);
  if (!issuerDetail) {
    throw new Error("issuer-not-found");
  }

  const nfseClient = buildNfseClient(issuerDetail);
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

  const ibsCbs =
    layout === "nt009" && nbsCode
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

    let nfseResult;
    try {
      nfseResult = await emitDpsWithProfile(nfseClient, buildParams, profile, {
        issuerId: issuer.id,
        environment: issuer.environment,
        tribFed: taxBreakdown.tribFed,
        unconditionalDiscount: taxBreakdown.unconditionalDiscount,
      });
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

      try {
        nfseResult = await emitDpsWithProfile(nfseClient, retryBuildParams, profile, {
          issuerId: issuer.id,
          environment: issuer.environment,
          tribFed: taxBreakdown.tribFed,
          unconditionalDiscount: taxBreakdown.unconditionalDiscount,
        });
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

    await persistAuthorizedInvoice({
      companyId: ctx.companyId,
      serviceInvoiceId: invoice.id,
      accountReceivableId: account.id,
      issuerId: issuer.id,
      issuerServiceProfileId: profile.id,
      issuerMunicipalRegistration: issuer.municipalRegistration,
      environment: issuer.environment,
      accessKey: nfseResult.chaveAcesso,
      nfseXml: nfseResult.xmlNfse,
      nfse: nfseResult.nfse,
    });

    return {
      serviceInvoiceId: invoice.id,
      authorized: true as const,
      dpsNumber: invoice.dpsNumber,
      accessKey: nfseResult.chaveAcesso,
    };
  } catch (error) {
    const message =
      error instanceof ReceitaRejectionError
        ? formatReceitaRejectionError(error)
        : error instanceof Error
          ? error.message
          : "Erro desconhecido";

    const persistPayload = {
      chaveAcesso: (error as { chaveAcesso?: string }).chaveAcesso,
      xmlNfse: (error as { xmlNfse?: string }).xmlNfse,
      idDps: (error as { idDps?: string }).idDps,
      nDPS: dpsNumber,
      issuerId: issuer.id,
      issuerServiceProfileId: profile.id,
      dpsSeries: issuer.dpsSeries,
      environment: issuer.environment,
    };

    const releasedDps = shouldReleaseReservedDps(
      error,
      Boolean(persistPayload.chaveAcesso && persistPayload.xmlNfse),
      false,
    );

    if (releasedDps) {
      await releaseReservedDpsNumber(issuer.id, dpsNumber);
    }

    if (persistPayload.chaveAcesso && persistPayload.xmlNfse) {
      await db
        .update(accountsReceivable)
        .set({
          nfseStatus: "error",
          updatedAt: new Date(),
        })
        .where(eq(accountsReceivable.id, account.id));

      await updateServiceInvoice(invoice.id, {
        status: "error",
        rejectionReason: buildPersistFailedReason(persistPayload),
      });

      throw new Error("persist-failed");
    }

    if (releasedDps) {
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

    throw error;
  }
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

  const client = buildNfseClient({
    ...issuer,
    environment: invoice.environment,
  });
  const result = await client.cancelar({
    chaveAcesso: invoice.accessKey,
    autor: { CNPJ: issuer.cnpj },
    cMotivo: JustificativaCancelamento.Outros,
    xMotivo: input.reason,
    dhEvento: new Date(Date.now() - 10_000),
  });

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
