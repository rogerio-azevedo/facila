import "server-only";

import {
  IndicadorFinal,
  TipoEnteGovernamental,
  TipoOperacao,
  type IbsCbsInputNt009,
} from "open-nfse";

import { normalizeIbsCbsCst } from "@/lib/nfse-tributacao-options";
import { parsePercent } from "@/lib/parse-percent";

const SUBITEMS_REQUIRING_TP_OPER = new Set(["2505", "1509", "1712", "1005"]);

type ProfileIbsCbsFields = {
  issqnCst: string;
  ibsCbsCst?: string | null;
  cClassTrib: string | null;
  cIndOp: string | null;
  cCredPres?: string | null;
  pDifUf?: string | null;
  pDifMun?: string | null;
  pDifCbs?: string | null;
  cstReg?: string | null;
  cClassTribReg?: string | null;
  indDest: string | null;
  finNfse: string | null;
  indFinal: string | null;
};

type ClientIbsCbsContext = {
  personType: "individual" | "organization";
  taxRegime?: string | null;
  governmentEntityType?: string | null;
};

function mapGovernmentEntityType(
  value: string | null | undefined,
): TipoEnteGovernamental | undefined {
  switch (value) {
    case "1":
      return TipoEnteGovernamental.Uniao;
    case "2":
      return TipoEnteGovernamental.Estado;
    case "3":
      return TipoEnteGovernamental.DistritoFederal;
    case "4":
      return TipoEnteGovernamental.Municipio;
    default:
      return undefined;
  }
}

export function buildIbsCbsFromProfileNt009(
  profile: ProfileIbsCbsFields,
  options?: {
    cTribNac?: string;
    client?: ClientIbsCbsContext;
  },
): IbsCbsInputNt009 {
  const cClassTrib = profile.cClassTrib?.replace(/\D/g, "") || "000001";
  const cst = normalizeIbsCbsCst(profile.ibsCbsCst ?? profile.issqnCst, cClassTrib);
  const safeClassTrib =
    cClassTrib.length === 6 && cClassTrib.slice(0, 3) === cst
      ? cClassTrib
      : `${cst}001`;

  const pDifUF = parsePercent(profile.pDifUf);
  const pDifMun = parsePercent(profile.pDifMun);
  const pDifCBS = parsePercent(profile.pDifCbs);
  const hasDiferimento =
    pDifUF !== undefined || pDifMun !== undefined || pDifCBS !== undefined;

  const cstReg = profile.cstReg?.replace(/\D/g, "");
  const cClassTribReg = profile.cClassTribReg?.replace(/\D/g, "");
  const hasTribRegular =
    Boolean(cstReg && cstReg.length === 3 && cClassTribReg && cClassTribReg.length === 6) &&
    cClassTribReg!.slice(0, 3) === cstReg;

  const cCredPres = profile.cCredPres?.replace(/\D/g, "");

  const tpEnteGov =
    options?.client?.taxRegime === "public_entity"
      ? mapGovernmentEntityType(options.client.governmentEntityType)
      : undefined;

  const subitem = (options?.cTribNac ?? "").replace(/\D/g, "").slice(0, 4);
  // E0903: tpOper obrigatório quando tpEnteGov é informado ou nos subitens 25.05, 15.09, 17.12 e 10.05.
  const tpOper =
    tpEnteGov !== undefined || SUBITEMS_REQUIRING_TP_OPER.has(subitem)
      ? TipoOperacao.FornecimentoComPagamentoPosterior
      : undefined;

  const defaultIndFinal =
    options?.client?.personType === "organization"
      ? IndicadorFinal.Nao
      : IndicadorFinal.Sim;

  const indFinal =
    profile.indFinal === "1"
      ? IndicadorFinal.Sim
      : profile.indFinal === "0"
        ? IndicadorFinal.Nao
        : defaultIndFinal;

  return {
    classificacao: {
      CST: cst,
      cClassTrib: safeClassTrib,
      ...(cCredPres && cCredPres.length === 2 ? { cCredPres } : {}),
      ...(hasTribRegular
        ? {
            tributacaoRegular: {
              CSTReg: cstReg!,
              cClassTribReg: cClassTribReg!,
            },
          }
        : {}),
      ...(hasDiferimento
        ? {
            diferimento: {
              pDifUF: pDifUF ?? 0,
              pDifMun: pDifMun ?? 0,
              pDifCBS: pDifCBS ?? 0,
            },
          }
        : {}),
    },
    indFinal,
    cIndOp: profile.cIndOp?.replace(/\D/g, "") || "050101",
    ...(tpOper !== undefined ? { tpOper } : {}),
    ...(tpEnteGov !== undefined ? { tpEnteGov } : {}),
  };
}

/**
 * Monta o bloco IBSCBS no formato direto do XML NT 004 / ISSNet 1.01 (uso exclusivo no fallback ISSNet).
 */
export function buildIbsCbsFromProfile(profile: ProfileIbsCbsFields) {
  const cClassTrib = profile.cClassTrib?.replace(/\D/g, "") || "000001";
  const cst = normalizeIbsCbsCst(profile.ibsCbsCst ?? profile.issqnCst, cClassTrib);
  const safeClassTrib =
    cClassTrib.length === 6 && cClassTrib.slice(0, 3) === cst
      ? cClassTrib
      : `${cst}001`;

  return {
    finNFSe: profile.finNfse || "0",
    indFinal: profile.indFinal || "1",
    cIndOp: profile.cIndOp?.replace(/\D/g, "") || "050101",
    indDest: profile.indDest || "0",
    valores: {
      trib: {
        gIBSCBS: {
          CST: cst,
          cClassTrib: safeClassTrib,
        },
      },
    },
  };
}
