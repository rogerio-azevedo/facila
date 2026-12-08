import { CST, TipoRetPisCofins, type TribFederal } from "open-nfse";

import type {
  ClientTaxRegime,
  IssuerPisCofinsRegime,
  IssuerTaxRegime,
} from "@/lib/nfse-tributacao-options";

const FEDERAL_WITHHOLDING_MIN_BRL = 10;

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toRate(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const num = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export type TaxCalculationIssuerInput = {
  opSimpNac: string;
  taxRegime?: IssuerTaxRegime | null;
  pisCofinsRegime?: IssuerPisCofinsRegime | null;
};

export type TaxCalculationProfileInput = {
  issRate: string | number;
  issRetained: boolean;
  irrfRetained?: boolean;
  irrfRate?: string | number | null;
  csrfRetained?: boolean;
  pisRetainedRate?: string | number | null;
  cofinsRetainedRate?: string | number | null;
  csllRetainedRate?: string | number | null;
  inssRetained?: boolean;
  inssRate?: string | number | null;
  pisCofinsCst?: string | null;
  emitOwnPisCofins?: boolean;
};

export type TaxCalculationClientInput = {
  personType: "individual" | "organization";
  taxRegime?: ClientTaxRegime | null;
  governmentEntityType?: string | null;
};

export type TaxCalculationContractOverrides = {
  issRetainedOverride?: boolean | null;
  irrfRetainedOverride?: boolean | null;
  csrfRetainedOverride?: boolean | null;
  inssRetainedOverride?: boolean | null;
};

export type EmissionTaxBreakdown = {
  vServ: number;
  unconditionalDiscount: number;
  taxBase: number;
  issRetained: boolean;
  issRate: number;
  vRetIss: number;
  vRetIrrf: number;
  vRetPis: number;
  vRetCofins: number;
  vRetCsllOnly: number;
  /** Consolidado conforme NT 007 (`vRetCSLL` = PIS + COFINS + CSLL retidos). */
  vRetCsllConsolidated: number;
  vRetCp: number;
  totalWithheld: number;
  estimatedNetAmount: number;
  tribFed?: TribFederal;
  notes: string[];
};

const VALID_PIS_COFINS_CSTS = new Set<string>(Object.values(CST));

function resolvePisCofinsCst(value: string | null | undefined, fallback: CST): CST {
  if (value && VALID_PIS_COFINS_CSTS.has(value)) {
    return value as CST;
  }
  return fallback;
}

function resolveTpRetPisCofins(
  hasPis: boolean,
  hasCofins: boolean,
  hasCsll: boolean,
): TipoRetPisCofins {
  if (hasPis && hasCofins && hasCsll) return TipoRetPisCofins.PisCofinsCsllRetidos;
  if (hasPis && hasCofins && !hasCsll) return TipoRetPisCofins.PisCofinsRetidosCsllNaoRetido;
  if (hasPis && !hasCofins && !hasCsll) return TipoRetPisCofins.PisRetidoCofinsCsllNaoRetido;
  if (!hasPis && hasCofins && !hasCsll) return TipoRetPisCofins.CofinsRetidoPisCsllNaoRetido;
  if (!hasPis && hasCofins && hasCsll) return TipoRetPisCofins.PisNaoRetidoCofinsCsllRetidos;
  if (!hasPis && !hasCofins && hasCsll) return TipoRetPisCofins.PisCofinsNaoRetidosCsllRetido;
  if (hasPis && !hasCofins && hasCsll) return TipoRetPisCofins.CofinsNaoRetidoPisCsllRetidos;
  return TipoRetPisCofins.PisCofinsCsllNaoRetidos;
}

/**
 * Calcula retenções federais (IRRF, CSRF — PIS/COFINS/CSLL segundo NT 007 — e INSS/CP),
 * retenção de ISS e débito próprio opcional de PIS/COFINS, respeitando as regras
 * entre Simples Nacional, MEI, Lucro Presumido e Lucro Real + perfil fiscal do tomador.
 */
export function calculateEmissionTaxes(params: {
  vServ: number;
  unconditionalDiscount?: number;
  issuer: TaxCalculationIssuerInput;
  profile: TaxCalculationProfileInput;
  client: TaxCalculationClientInput;
  contractOverrides?: TaxCalculationContractOverrides | null;
}): EmissionTaxBreakdown {
  const notes: string[] = [];
  const vServ = roundMoney(Math.max(0, params.vServ));
  const unconditionalDiscount = roundMoney(
    Math.min(vServ, Math.max(0, params.unconditionalDiscount ?? 0)),
  );
  const taxBase = roundMoney(Math.max(0, vServ - unconditionalDiscount));

  const isNonOptant = params.issuer.opSimpNac === "1";
  const isMei = params.issuer.opSimpNac === "2";
  const isClientOrg = params.client.personType === "organization";
  const isClientSimplesOrMei =
    params.client.taxRegime === "simples_nacional" || params.client.taxRegime === "mei";

  const issRate = toRate(params.profile.issRate, 0);
  const issRetained =
    !isMei &&
    (params.contractOverrides?.issRetainedOverride ?? params.profile.issRetained);
  const vRetIss = issRetained ? roundMoney((taxBase * issRate) / 100) : 0;

  // 1. IRRF — apenas Não Optante (Presumido/Real) para tomador PJ
  const wantsIrrf =
    params.contractOverrides?.irrfRetainedOverride ?? Boolean(params.profile.irrfRetained);
  const irrfRate = toRate(params.profile.irrfRate, 0);
  let vRetIrrf = 0;

  if (wantsIrrf && irrfRate > 0) {
    if (!isNonOptant) {
      notes.push("IRRF dispensado: emitente optante pelo Simples Nacional / MEI.");
    } else if (!isClientOrg) {
      notes.push("IRRF dispensado: tomador pessoa física.");
    } else {
      const rawIrrf = roundMoney((taxBase * irrfRate) / 100);
      if (rawIrrf >= FEDERAL_WITHHOLDING_MIN_BRL || params.contractOverrides?.irrfRetainedOverride === true) {
        vRetIrrf = rawIrrf;
      } else {
        notes.push(
          `IRRF (${irrfRate.toFixed(2)}% = R$ ${rawIrrf.toFixed(2)}) dispensado por estar abaixo de R$ 10,00.`,
        );
      }
    }
  }

  // 2. CSRF (PIS 0,65% + COFINS 3,00% + CSLL 1,00% = 4,65%) — Art. 30 Lei 10.833/2003
  const wantsCsrf =
    params.contractOverrides?.csrfRetainedOverride ?? Boolean(params.profile.csrfRetained);
  const pisRetRate = toRate(params.profile.pisRetainedRate, 0.65);
  const cofinsRetRate = toRate(params.profile.cofinsRetainedRate, 3.0);
  const csllRetRate = toRate(params.profile.csllRetainedRate, 1.0);

  let vRetPis = 0;
  let vRetCofins = 0;
  let vRetCsllOnly = 0;

  if (wantsCsrf) {
    if (!isNonOptant) {
      notes.push("CSRF (4,65%) dispensada: emitente optante pelo Simples Nacional / MEI.");
    } else if (!isClientOrg) {
      notes.push("CSRF (4,65%) dispensada: tomador pessoa física.");
    } else if (isClientSimplesOrMei) {
      notes.push("CSRF (4,65%) dispensada: tomador optante pelo Simples Nacional / MEI.");
    } else {
      const rawPis = roundMoney((taxBase * pisRetRate) / 100);
      const rawCofins = roundMoney((taxBase * cofinsRetRate) / 100);
      const rawCsll = roundMoney((taxBase * csllRetRate) / 100);
      const rawTotal = roundMoney(rawPis + rawCofins + rawCsll);

      if (
        rawTotal >= FEDERAL_WITHHOLDING_MIN_BRL ||
        params.contractOverrides?.csrfRetainedOverride === true
      ) {
        vRetPis = rawPis;
        vRetCofins = rawCofins;
        vRetCsllOnly = rawCsll;
      } else {
        notes.push(
          `CSRF (R$ ${rawTotal.toFixed(2)}) dispensada por estar abaixo de R$ 10,00.`,
        );
      }
    }
  }

  // Regra NT 007: PIS/COFINS/CSLL retidos são consolidados em vRetCSLL com tpRetPisCofins (0, 3..9).
  const vRetCsllConsolidated = roundMoney(vRetPis + vRetCofins + vRetCsllOnly);
  const hasCsrfRetained = vRetCsllConsolidated > 0;

  // 3. INSS / CP (11% cessão de mão de obra / empreitada — aplica-se a Presumido, Real e Simples Anexo IV)
  const wantsInss =
    params.contractOverrides?.inssRetainedOverride ?? Boolean(params.profile.inssRetained);
  const inssRate = toRate(params.profile.inssRate, 0);
  let vRetCp = 0;

  if (wantsInss && inssRate > 0) {
    if (isMei) {
      notes.push("INSS não retido automaticamente para MEI.");
    } else if (!isClientOrg) {
      notes.push("INSS dispensado: tomador pessoa física.");
    } else {
      vRetCp = roundMoney((taxBase * inssRate) / 100);
    }
  }

  // 4. PIS/COFINS apuração própria (opcional, exclusivamente Não Optante)
  const emitOwnPisCofins = isNonOptant && Boolean(params.profile.emitOwnPisCofins);
  let piscofins: TribFederal["piscofins"];

  if (emitOwnPisCofins) {
    const pisOwnRate = params.issuer.pisCofinsRegime === "nao_cumulativo" ? 1.65 : 0.65;
    const cofinsOwnRate = params.issuer.pisCofinsRegime === "nao_cumulativo" ? 7.6 : 3.0;
    const vPis = roundMoney((taxBase * pisOwnRate) / 100);
    const vCofins = roundMoney((taxBase * cofinsOwnRate) / 100);
    piscofins = {
      CST: resolvePisCofinsCst(params.profile.pisCofinsCst, CST.TributavelAliquotaBasica),
      vBCPisCofins: taxBase,
      pAliqPis: pisOwnRate,
      pAliqCofins: cofinsOwnRate,
      vPis,
      vCofins,
      tpRetPisCofins: resolveTpRetPisCofins(vRetPis > 0, vRetCofins > 0, vRetCsllOnly > 0),
    };
  } else if (hasCsrfRetained) {
    // Sem destaque de débito próprio, mas precisa informar tpRetPisCofins conforme NT 007
    piscofins = {
      CST: resolvePisCofinsCst(params.profile.pisCofinsCst, CST.Nenhum),
      tpRetPisCofins: resolveTpRetPisCofins(vRetPis > 0, vRetCofins > 0, vRetCsllOnly > 0),
    };
  }

  const hasTribFed =
    Boolean(piscofins) || vRetCp > 0 || vRetIrrf > 0 || vRetCsllConsolidated > 0;

  const tribFed: TribFederal | undefined = hasTribFed
    ? {
        ...(piscofins ? { piscofins } : {}),
        ...(vRetCp > 0 ? { vRetCP: vRetCp } : {}),
        ...(vRetIrrf > 0 ? { vRetIRRF: vRetIrrf } : {}),
        ...(vRetCsllConsolidated > 0 ? { vRetCSLL: vRetCsllConsolidated } : {}),
      }
    : undefined;

  const totalWithheld = roundMoney(vRetIss + vRetIrrf + vRetCsllConsolidated + vRetCp);
  const estimatedNetAmount = roundMoney(Math.max(0, taxBase - totalWithheld));

  return {
    vServ,
    unconditionalDiscount,
    taxBase,
    issRetained,
    issRate,
    vRetIss,
    vRetIrrf,
    vRetPis,
    vRetCofins,
    vRetCsllOnly,
    vRetCsllConsolidated,
    vRetCp,
    totalWithheld,
    estimatedNetAmount,
    tribFed,
    notes,
  };
}
