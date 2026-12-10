import "server-only";

import { XMLParser } from "fast-xml-parser";

import {
  resolveSefazEndpoint,
  type NfeEnvironment,
  type SefazAuthority,
} from "@/lib/nfe/uf-ibge";
import { sendSefazSoapRequest } from "@/server/nfe/soap-client";
import {
  buildConsCadXml,
  buildConsReciNfeXml,
  buildConsSitNfeXml,
  buildConsStatServXml,
  buildEnvEventoXml,
  buildEnviNfeXml,
} from "@/server/nfe/xml-builder";

export type SefazCertPair = {
  certPem: string;
  keyPem: string;
};

export type SefazStatusResult = {
  ok: boolean;
  cStat: string;
  xMotivo: string;
  authority: SefazAuthority;
  tMed?: number;
  dhRecbto?: string;
};

export type SefazAuthorizationResult = {
  outcome:
    | "authorized"
    | "processing"
    | "rejected"
    | "denied"
    | "duplicate";
  authority: SefazAuthority;
  cStat: string;
  xMotivo: string;
  protocol?: string;
  receiptNumber?: string;
  dhRecbto?: string;
  protNFeXml?: string;
};

export type SefazProtocolConsultResult = {
  outcome: "authorized" | "cancelled" | "denied" | "not_found" | "other";
  authority: SefazAuthority;
  cStat: string;
  xMotivo: string;
  protocol?: string;
  dhRecbto?: string;
  protNFeXml?: string;
};

export type SefazEventResult = {
  authorized: boolean;
  authority: SefazAuthority;
  cStat: string;
  xMotivo: string;
  protocol?: string;
  dhRegEvento?: string;
  retEventoXml?: string;
};

export type SefazInutilizationResult = {
  authorized: boolean;
  authority: SefazAuthority;
  cStat: string;
  xMotivo: string;
  protocol?: string;
  retInutXml?: string;
};

export type SefazCadastroResult = {
  ok: boolean;
  authority: SefazAuthority;
  cStat: string;
  xMotivo: string;
  ie?: string;
  cSit?: string;
  xNome?: string;
  cnae?: string;
};

export interface ProductInvoiceGateway {
  checkServiceStatus(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazStatusResult>;

  authorizeNfe(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    idLote: string;
    signedNfeXml: string;
    cert: SefazCertPair;
    tpEmis?: number;
    indSinc?: "0" | "1";
  }): Promise<SefazAuthorizationResult>;

  consultBatchReceipt(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    receiptNumber: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazAuthorizationResult>;

  consultProtocol(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    accessKey: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazProtocolConsultResult>;

  sendEvent(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    idLote: string;
    signedEventoXml: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazEventResult>;

  inutilizeRange(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    signedInutXml: string;
    cert: SefazCertPair;
  }): Promise<SefazInutilizationResult>;

  consultCadastro(params: {
    ufOrIbge: string;
    cnpj: string;
    cert: SefazCertPair;
  }): Promise<SefazCadastroResult>;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
});

function findFirstObject(obj: unknown, keyName: string): Record<string, unknown> | null {
  if (!obj || typeof obj !== "object") return null;
  const record = obj as Record<string, unknown>;
  if (keyName in record) {
    const val = record[keyName];
    if (Array.isArray(val)) {
      return (val[0] as Record<string, unknown>) ?? null;
    }
    if (val && typeof val === "object") {
      return val as Record<string, unknown>;
    }
  }
  for (const val of Object.values(record)) {
    if (Array.isArray(val)) {
      for (const item of val) {
        const found = findFirstObject(item, keyName);
        if (found) return found;
      }
    } else if (val && typeof val === "object") {
      const found = findFirstObject(val, keyName);
      if (found) return found;
    }
  }
  return null;
}

function asStr(val: unknown): string {
  if (val === undefined || val === null) return "";
  return String(val).trim();
}

function extractRawTagXml(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`, "i");
  const match = regex.exec(xml);
  return match?.[0];
}

export function parseStatusServiceResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazStatusResult {
  const parsed = xmlParser.parse(responseXml);
  const ret = findFirstObject(parsed, "retConsStatServ");
  const cStat = asStr(ret?.cStat);
  const xMotivo = asStr(ret?.xMotivo) || "Sem resposta detalhada da SEFAZ";
  const tMedStr = asStr(ret?.tMed);
  return {
    ok: cStat === "107",
    cStat,
    xMotivo,
    authority,
    tMed: tMedStr ? Number(tMedStr) : undefined,
    dhRecbto: asStr(ret?.dhRecbto) || undefined,
  };
}

export function parseAuthorizationResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazAuthorizationResult {
  const parsed = xmlParser.parse(responseXml);
  const retEnvi =
    findFirstObject(parsed, "retEnviNFe") ?? findFirstObject(parsed, "retConsReciNFe");
  const infProt = findFirstObject(retEnvi, "infProt");
  const infRec = findFirstObject(retEnvi, "infRec");

  const protCStat = asStr(infProt?.cStat);
  const batchCStat = asStr(retEnvi?.cStat);
  const cStat = protCStat || batchCStat;
  const xMotivo =
    asStr(infProt?.xMotivo) || asStr(retEnvi?.xMotivo) || "Retorno sem motivo informado";
  const protocol = asStr(infProt?.nProt) || undefined;
  const receiptNumber = asStr(infRec?.nRec) || undefined;
  const dhRecbto = asStr(infProt?.dhRecbto) || asStr(retEnvi?.dhRecbto) || undefined;
  const protNFeXml = extractRawTagXml(responseXml, "protNFe");

  if (cStat === "100" || cStat === "150") {
    return {
      outcome: "authorized",
      authority,
      cStat,
      xMotivo,
      protocol,
      dhRecbto,
      protNFeXml,
    };
  }

  if (cStat === "103" || cStat === "105") {
    return {
      outcome: "processing",
      authority,
      cStat,
      xMotivo,
      receiptNumber,
      dhRecbto,
    };
  }

  if (cStat === "110" || cStat === "301" || cStat === "302" || cStat === "303") {
    return {
      outcome: "denied",
      authority,
      cStat,
      xMotivo,
      protocol,
      dhRecbto,
      protNFeXml,
    };
  }

  if (cStat === "204" || cStat === "539") {
    return {
      outcome: "duplicate",
      authority,
      cStat,
      xMotivo,
      protocol,
      dhRecbto,
    };
  }

  return {
    outcome: "rejected",
    authority,
    cStat,
    xMotivo,
    protocol,
    dhRecbto,
  };
}

export function parseProtocolConsultResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazProtocolConsultResult {
  const parsed = xmlParser.parse(responseXml);
  const ret = findFirstObject(parsed, "retConsSitNFe");
  const infProt = findFirstObject(ret, "infProt");
  const cStat = asStr(ret?.cStat) || asStr(infProt?.cStat);
  const xMotivo = asStr(ret?.xMotivo) || asStr(infProt?.xMotivo) || "Sem retorno";
  const protocol = asStr(infProt?.nProt) || undefined;
  const dhRecbto = asStr(infProt?.dhRecbto) || asStr(ret?.dhRecbto) || undefined;
  const protNFeXml = extractRawTagXml(responseXml, "protNFe");

  if (cStat === "100" || cStat === "150") {
    return { outcome: "authorized", authority, cStat, xMotivo, protocol, dhRecbto, protNFeXml };
  }
  if (cStat === "101" || cStat === "151") {
    return { outcome: "cancelled", authority, cStat, xMotivo, protocol, dhRecbto, protNFeXml };
  }
  if (cStat === "110" || cStat === "301" || cStat === "302") {
    return { outcome: "denied", authority, cStat, xMotivo, protocol, dhRecbto, protNFeXml };
  }
  if (cStat === "217" || cStat === "561" || cStat === "562") {
    return { outcome: "not_found", authority, cStat, xMotivo };
  }
  return { outcome: "other", authority, cStat, xMotivo, protocol, dhRecbto, protNFeXml };
}

export function parseEventResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazEventResult {
  const parsed = xmlParser.parse(responseXml);
  const retEnv = findFirstObject(parsed, "retEnvEvento");
  const infEvento = findFirstObject(retEnv, "infEvento");

  const cStat = asStr(infEvento?.cStat) || asStr(retEnv?.cStat);
  const xMotivo = asStr(infEvento?.xMotivo) || asStr(retEnv?.xMotivo) || "Sem retorno";
  const protocol = asStr(infEvento?.nProt) || undefined;
  const dhRegEvento = asStr(infEvento?.dhRegEvento) || undefined;
  const retEventoXml = extractRawTagXml(responseXml, "retEvento");

  const authorized = cStat === "135" || cStat === "136" || cStat === "155";
  return {
    authorized,
    authority,
    cStat,
    xMotivo,
    protocol,
    dhRegEvento,
    retEventoXml,
  };
}

export function parseInutilizationResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazInutilizationResult {
  const parsed = xmlParser.parse(responseXml);
  const retInut = findFirstObject(parsed, "retInutNFe");
  const infInut = findFirstObject(retInut, "infInut");
  const cStat = asStr(infInut?.cStat);
  const xMotivo = asStr(infInut?.xMotivo) || "Sem retorno";
  const protocol = asStr(infInut?.nProt) || undefined;
  const retInutXml = extractRawTagXml(responseXml, "retInutNFe");

  return {
    authorized: cStat === "102",
    authority,
    cStat,
    xMotivo,
    protocol,
    retInutXml,
  };
}

export function wrapConsCadPayloadForAuthority(uf: string, consCadXml: string): string {
  // SEFAZ-MT exige tag <nfeDadosMsg> interna extra envolvendo <ConsCad> em CadConsultaCadastro4
  // (mesma peculiaridade tratada por ACBr e nfephp-org/sped-nfe).
  if (uf.trim().toUpperCase() === "MT") {
    return `<nfeDadosMsg>${consCadXml}</nfeDadosMsg>`;
  }
  return consCadXml;
}

export function parseCadastroResponse(
  responseXml: string,
  authority: SefazAuthority,
): SefazCadastroResult {
  const parsed = xmlParser.parse(responseXml);
  const infCons = findFirstObject(parsed, "infCons");
  const rawInfCad = infCons?.infCad;
  const infCadList: Record<string, unknown>[] = Array.isArray(rawInfCad)
    ? rawInfCad.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
      )
    : rawInfCad && typeof rawInfCad === "object"
      ? [rawInfCad as Record<string, unknown>]
      : [];
  const infCad =
    infCadList.find((item) => asStr(item.cSit) === "1") ??
    infCadList[0] ??
    findFirstObject(infCons, "infCad");
  const cStat = asStr(infCons?.cStat);
  const xMotivo = asStr(infCons?.xMotivo) || "Sem retorno";
  const cSit = asStr(infCad?.cSit) || undefined;

  return {
    ok: (cStat === "111" || cStat === "112") && cSit === "1",
    authority,
    cStat,
    xMotivo,
    ie: asStr(infCad?.IE) || undefined,
    cSit,
    xNome: asStr(infCad?.xNome) || undefined,
    cnae: asStr(infCad?.CNAE) || undefined,
  };
}

export class SefazDirectGateway implements ProductInvoiceGateway {
  async checkServiceStatus(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazStatusResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeStatusServico4",
      tpEmis: params.tpEmis,
    });
    const payloadXml = buildConsStatServXml({
      cUF: endpoint.cUF,
      environment: params.environment,
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeStatusServico4",
      payloadXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 15_000,
    });
    return parseStatusServiceResponse(responseXml, endpoint.authority);
  }

  async authorizeNfe(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    idLote: string;
    signedNfeXml: string;
    cert: SefazCertPair;
    tpEmis?: number;
    indSinc?: "0" | "1";
  }): Promise<SefazAuthorizationResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeAutorizacao4",
      tpEmis: params.tpEmis,
    });
    const payloadXml = buildEnviNfeXml({
      idLote: params.idLote,
      signedNfeXml: params.signedNfeXml,
      indSinc: params.indSinc ?? "1",
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeAutorizacao4",
      payloadXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 25_000,
    });
    return parseAuthorizationResponse(responseXml, endpoint.authority);
  }

  async consultBatchReceipt(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    receiptNumber: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazAuthorizationResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeRetAutorizacao4",
      tpEmis: params.tpEmis,
    });
    const payloadXml = buildConsReciNfeXml({
      receiptNumber: params.receiptNumber,
      environment: params.environment,
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeRetAutorizacao4",
      payloadXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 20_000,
    });
    return parseAuthorizationResponse(responseXml, endpoint.authority);
  }

  async consultProtocol(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    accessKey: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazProtocolConsultResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeConsultaProtocolo4",
      tpEmis: params.tpEmis,
    });
    const payloadXml = buildConsSitNfeXml({
      accessKey: params.accessKey,
      environment: params.environment,
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeConsultaProtocolo4",
      payloadXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 20_000,
    });
    return parseProtocolConsultResponse(responseXml, endpoint.authority);
  }

  async sendEvent(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    idLote: string;
    signedEventoXml: string;
    cert: SefazCertPair;
    tpEmis?: number;
  }): Promise<SefazEventResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeRecepcaoEvento4",
      tpEmis: params.tpEmis,
    });
    const payloadXml = buildEnvEventoXml({
      idLote: params.idLote,
      signedEventoXml: params.signedEventoXml,
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeRecepcaoEvento4",
      payloadXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 25_000,
    });
    return parseEventResponse(responseXml, endpoint.authority);
  }

  async inutilizeRange(params: {
    ufOrIbge: string;
    environment: NfeEnvironment;
    signedInutXml: string;
    cert: SefazCertPair;
  }): Promise<SefazInutilizationResult> {
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: params.environment,
      service: "NFeInutilizacao4",
    });
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "NFeInutilizacao4",
      payloadXml: params.signedInutXml,
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 25_000,
    });
    return parseInutilizationResponse(responseXml, endpoint.authority);
  }

  async consultCadastro(params: {
    ufOrIbge: string;
    cnpj: string;
    cert: SefazCertPair;
  }): Promise<SefazCadastroResult> {
    // CadConsultaCadastro4 sempre utiliza ambiente de produção
    const endpoint = resolveSefazEndpoint({
      ufOrIbge: params.ufOrIbge,
      environment: "producao",
      service: "CadConsultaCadastro4",
    });
    const consCadXml = buildConsCadXml({
      uf: endpoint.uf,
      cnpj: params.cnpj,
    });
    const payloadXml = wrapConsCadPayloadForAuthority(endpoint.uf, consCadXml);
    const { responseXml } = await sendSefazSoapRequest({
      url: endpoint.url,
      service: "CadConsultaCadastro4",
      payloadXml,
      soapHeader: {
        cUF: endpoint.cUF,
        versaoDados: "2.00",
      },
      certPem: params.cert.certPem,
      keyPem: params.cert.keyPem,
      timeoutMs: 20_000,
    });
    return parseCadastroResponse(responseXml, endpoint.authority);
  }
}

export const defaultProductInvoiceGateway: ProductInvoiceGateway = new SefazDirectGateway();
