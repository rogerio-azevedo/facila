export type NfeEnvironment = "homologacao" | "producao";

export type SefazAuthority =
  | "AM"
  | "BA"
  | "GO"
  | "MG"
  | "MS"
  | "MT"
  | "PE"
  | "PR"
  | "RS"
  | "SP"
  | "SVAN"
  | "SVRS"
  | "SVCAN"
  | "SVCRS";

export type SefazServiceName =
  | "NFeStatusServico4"
  | "NFeAutorizacao4"
  | "NFeRetAutorizacao4"
  | "NFeConsultaProtocolo4"
  | "NFeInutilizacao4"
  | "NFeRecepcaoEvento4"
  | "CadConsultaCadastro4";

export type UfFiscalMeta = {
  uf: string;
  cUF: string;
  authority: SefazAuthority;
  svcAuthority: "SVCAN" | "SVCRS";
  /** Offset padrão em relação ao UTC (ex.: -03:00 para BRT, -04:00 para AMT/MT/MS/RO/RR, -05:00 para AC) */
  tzOffset: string;
};

export const UF_FISCAL_META: Record<string, UfFiscalMeta> = {
  AC: { uf: "AC", cUF: "12", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-05:00" },
  AL: { uf: "AL", cUF: "27", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  AP: { uf: "AP", cUF: "16", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  AM: { uf: "AM", cUF: "13", authority: "AM", svcAuthority: "SVCRS", tzOffset: "-04:00" },
  BA: { uf: "BA", cUF: "29", authority: "BA", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  CE: { uf: "CE", cUF: "23", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  DF: { uf: "DF", cUF: "53", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  ES: { uf: "ES", cUF: "32", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  GO: { uf: "GO", cUF: "52", authority: "GO", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  MA: { uf: "MA", cUF: "21", authority: "SVAN", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  MG: { uf: "MG", cUF: "31", authority: "MG", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  MS: { uf: "MS", cUF: "50", authority: "MS", svcAuthority: "SVCRS", tzOffset: "-04:00" },
  MT: { uf: "MT", cUF: "51", authority: "MT", svcAuthority: "SVCRS", tzOffset: "-04:00" },
  PA: { uf: "PA", cUF: "15", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  PB: { uf: "PB", cUF: "25", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  PE: { uf: "PE", cUF: "26", authority: "PE", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  PI: { uf: "PI", cUF: "22", authority: "SVRS", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  PR: { uf: "PR", cUF: "41", authority: "PR", svcAuthority: "SVCRS", tzOffset: "-03:00" },
  RJ: { uf: "RJ", cUF: "33", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  RN: { uf: "RN", cUF: "24", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  RO: { uf: "RO", cUF: "11", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-04:00" },
  RR: { uf: "RR", cUF: "14", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-04:00" },
  RS: { uf: "RS", cUF: "43", authority: "RS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  SC: { uf: "SC", cUF: "42", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  SE: { uf: "SE", cUF: "28", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  SP: { uf: "SP", cUF: "35", authority: "SP", svcAuthority: "SVCAN", tzOffset: "-03:00" },
  TO: { uf: "TO", cUF: "17", authority: "SVRS", svcAuthority: "SVCAN", tzOffset: "-03:00" },
};

export function getUfFiscalMeta(ufOrIbge: string): UfFiscalMeta {
  const clean = ufOrIbge.trim().toUpperCase();
  if (UF_FISCAL_META[clean]) return UF_FISCAL_META[clean]!;
  const prefix = clean.slice(0, 2);
  const byCode = Object.values(UF_FISCAL_META).find((m) => m.cUF === prefix);
  if (byCode) return byCode;
  throw new Error(`UF ou código IBGE inválido: ${ufOrIbge}`);
}

export const SEFAZ_SOAP_META: Record<
  SefazServiceName,
  { wsdlNamespace: string; soapAction: string }
> = {
  NFeStatusServico4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeStatusServico4/nfeStatusServicoNF",
  },
  NFeAutorizacao4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeAutorizacao4/nfeAutorizacaoLote",
  },
  NFeRetAutorizacao4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRetAutorizacao4/nfeRetAutorizacaoLote",
  },
  NFeConsultaProtocolo4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeConsultaProtocolo4/nfeConsultaNF",
  },
  NFeInutilizacao4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeInutilizacao4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeInutilizacao4/nfeInutilizacaoNF",
  },
  NFeRecepcaoEvento4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/NFeRecepcaoEvento4/nfeRecepcaoEvento",
  },
  CadConsultaCadastro4: {
    wsdlNamespace: "http://www.portalfiscal.inf.br/nfe/wsdl/CadConsultaCadastro4",
    soapAction: "http://www.portalfiscal.inf.br/nfe/wsdl/CadConsultaCadastro4/consultaCadastro",
  },
};

type AuthorityEndpoints = Partial<Record<SefazServiceName, string>>;

/**
 * URLs oficiais públicas dos Web Services NF-e 4.00 (Portal Nacional da NF-e — nfe.fazenda.gov.br).
 */
export const SEFAZ_ENDPOINTS: Record<
  SefazAuthority,
  Record<NfeEnvironment, AuthorityEndpoints>
> = {
  SP: {
    producao: {
      NFeStatusServico4: "https://nfe.fazenda.sp.gov.br/ws/nfestatusservico4.asmx",
      NFeAutorizacao4: "https://nfe.fazenda.sp.gov.br/ws/nfeautorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe.fazenda.sp.gov.br/ws/nferetautorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe.fazenda.sp.gov.br/ws/nfeconsultaprotocolo4.asmx",
      NFeInutilizacao4: "https://nfe.fazenda.sp.gov.br/ws/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe.fazenda.sp.gov.br/ws/nferecepcaoevento4.asmx",
      CadConsultaCadastro4: "https://nfe.fazenda.sp.gov.br/ws/cadconsultacadastro4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nfestatusservico4.asmx",
      NFeAutorizacao4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeautorizacao4.asmx",
      NFeRetAutorizacao4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nferetautorizacao4.asmx",
      NFeConsultaProtocolo4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeconsultaprotocolo4.asmx",
      NFeInutilizacao4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://homologacao.nfe.fazenda.sp.gov.br/ws/nferecepcaoevento4.asmx",
      CadConsultaCadastro4: "https://nfe.fazenda.sp.gov.br/ws/cadconsultacadastro4.asmx",
    },
  },
  SVRS: {
    producao: {
      NFeStatusServico4: "https://nfe.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeInutilizacao4: "https://nfe.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      CadConsultaCadastro4: "https://cad.svrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeInutilizacao4: "https://nfe-homologacao.svrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe-homologacao.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      CadConsultaCadastro4: "https://cad.svrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx",
    },
  },
  SVAN: {
    producao: {
      NFeStatusServico4: "https://www.sefazvirtual.fazenda.gov.br/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://www.sefazvirtual.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://www.sefazvirtual.fazenda.gov.br/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://www.sefazvirtual.fazenda.gov.br/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeInutilizacao4: "https://www.sefazvirtual.fazenda.gov.br/NFeInutilizacao4/NFeInutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://www.sefazvirtual.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://hom.sefazvirtual.fazenda.gov.br/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://hom.sefazvirtual.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://hom.sefazvirtual.fazenda.gov.br/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://hom.sefazvirtual.fazenda.gov.br/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeInutilizacao4: "https://hom.sefazvirtual.fazenda.gov.br/NFeInutilizacao4/NFeInutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://hom.sefazvirtual.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    },
  },
  MG: {
    producao: {
      NFeStatusServico4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeStatusServico4",
      NFeAutorizacao4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.fazenda.mg.gov.br/nfe2/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.fazenda.mg.gov.br/nfe2/services/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeStatusServico4",
      NFeAutorizacao4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://hnfe.fazenda.mg.gov.br/nfe2/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.fazenda.mg.gov.br/nfe2/services/CadConsultaCadastro4",
    },
  },
  RS: {
    producao: {
      NFeStatusServico4: "https://nfe.sefazrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe.sefazrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe.sefazrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe.sefazrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeInutilizacao4: "https://nfe.sefazrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe.sefazrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      CadConsultaCadastro4: "https://cad.sefazrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeInutilizacao4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/nfeinutilizacao/nfeinutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe-homologacao.sefazrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
      CadConsultaCadastro4: "https://cad.sefazrs.rs.gov.br/ws/cadconsultacadastro/cadconsultacadastro4.asmx",
    },
  },
  PR: {
    producao: {
      NFeStatusServico4: "https://nfe.sefa.pr.gov.br/nfe/NFeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefa.pr.gov.br/nfe/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefa.pr.gov.br/nfe/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefa.pr.gov.br/nfe/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfe.sefa.pr.gov.br/nfe/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefa.pr.gov.br/nfe/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefa.pr.gov.br/nfe/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeStatusServico4",
      NFeAutorizacao4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://homologacao.nfe.sefa.pr.gov.br/nfe/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefa.pr.gov.br/nfe/CadConsultaCadastro4",
    },
  },
  BA: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.ba.gov.br/webservices/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe.sefaz.ba.gov.br/webservices/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe.sefaz.ba.gov.br/webservices/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe.sefaz.ba.gov.br/webservices/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeInutilizacao4: "https://nfe.sefaz.ba.gov.br/webservices/NFeInutilizacao4/NFeInutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://nfe.sefaz.ba.gov.br/webservices/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
      CadConsultaCadastro4: "https://nfe.sefaz.ba.gov.br/webservices/CadConsultaCadastro4/CadConsultaCadastro4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeInutilizacao4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeInutilizacao4/NFeInutilizacao4.asmx",
      NFeRecepcaoEvento4: "https://hnfe.sefaz.ba.gov.br/webservices/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
      CadConsultaCadastro4: "https://nfe.sefaz.ba.gov.br/webservices/CadConsultaCadastro4/CadConsultaCadastro4.asmx",
    },
  },
  GO: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefaz.go.gov.br/nfe/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.go.gov.br/nfe/services/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeStatusServico4",
      NFeAutorizacao4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://homolog.sefaz.go.gov.br/nfe/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.go.gov.br/nfe/services/CadConsultaCadastro4",
    },
  },
  MT: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeConsulta4",
      NFeInutilizacao4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/NfeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/RecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeStatusServico4",
      NFeAutorizacao4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeAutorizacao4",
      NFeRetAutorizacao4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeConsulta4",
      NFeInutilizacao4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/NfeInutilizacao4",
      NFeRecepcaoEvento4: "https://homologacao.sefaz.mt.gov.br/nfews/v2/services/RecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.mt.gov.br/nfews/v2/services/CadConsultaCadastro4",
    },
  },
  MS: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.ms.gov.br/ws/NFeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefaz.ms.gov.br/ws/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfe.sefaz.ms.gov.br/ws/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.ms.gov.br/ws/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeStatusServico4",
      NFeAutorizacao4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://hom.nfe.sefaz.ms.gov.br/ws/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.ms.gov.br/ws/CadConsultaCadastro4",
    },
  },
  PE: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/CadConsultaCadastro4",
    },
    homologacao: {
      NFeStatusServico4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeStatusServico4",
      NFeAutorizacao4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeAutorizacao4",
      NFeRetAutorizacao4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeConsultaProtocolo4",
      NFeInutilizacao4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfehomolog.sefaz.pe.gov.br/nfe-service/services/NFeRecepcaoEvento4",
      CadConsultaCadastro4: "https://nfe.sefaz.pe.gov.br/nfe-service/services/CadConsultaCadastro4",
    },
  },
  AM: {
    producao: {
      NFeStatusServico4: "https://nfe.sefaz.am.gov.br/services2/services/NfeStatusServico4",
      NFeAutorizacao4: "https://nfe.sefaz.am.gov.br/services2/services/NfeAutorizacao4",
      NFeRetAutorizacao4: "https://nfe.sefaz.am.gov.br/services2/services/NfeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://nfe.sefaz.am.gov.br/services2/services/NfeConsulta4",
      NFeInutilizacao4: "https://nfe.sefaz.am.gov.br/services2/services/NfeInutilizacao4",
      NFeRecepcaoEvento4: "https://nfe.sefaz.am.gov.br/services2/services/RecepcaoEvento4",
    },
    homologacao: {
      NFeStatusServico4: "https://homnfe.sefaz.am.gov.br/services2/services/NfeStatusServico4",
      NFeAutorizacao4: "https://homnfe.sefaz.am.gov.br/services2/services/NfeAutorizacao4",
      NFeRetAutorizacao4: "https://homnfe.sefaz.am.gov.br/services2/services/NfeRetAutorizacao4",
      NFeConsultaProtocolo4: "https://homnfe.sefaz.am.gov.br/services2/services/NfeConsulta4",
      NFeInutilizacao4: "https://homnfe.sefaz.am.gov.br/services2/services/NfeInutilizacao4",
      NFeRecepcaoEvento4: "https://homnfe.sefaz.am.gov.br/services2/services/RecepcaoEvento4",
    },
  },
  SVCAN: {
    producao: {
      NFeStatusServico4: "https://www.svc.fazenda.gov.br/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://www.svc.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://www.svc.fazenda.gov.br/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://www.svc.fazenda.gov.br/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeRecepcaoEvento4: "https://www.svc.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://hom.svc.fazenda.gov.br/NFeStatusServico4/NFeStatusServico4.asmx",
      NFeAutorizacao4: "https://hom.svc.fazenda.gov.br/NFeAutorizacao4/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://hom.svc.fazenda.gov.br/NFeRetAutorizacao4/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://hom.svc.fazenda.gov.br/NFeConsultaProtocolo4/NFeConsultaProtocolo4.asmx",
      NFeRecepcaoEvento4: "https://hom.svc.fazenda.gov.br/NFeRecepcaoEvento4/NFeRecepcaoEvento4.asmx",
    },
  },
  SVCRS: {
    producao: {
      NFeStatusServico4: "https://nfe.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeRecepcaoEvento4: "https://nfe.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
    },
    homologacao: {
      NFeStatusServico4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeStatusServico/NfeStatusServico4.asmx",
      NFeAutorizacao4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx",
      NFeRetAutorizacao4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeRetAutorizacao/NFeRetAutorizacao4.asmx",
      NFeConsultaProtocolo4: "https://nfe-homologacao.svrs.rs.gov.br/ws/NfeConsulta/NfeConsulta4.asmx",
      NFeRecepcaoEvento4: "https://nfe-homologacao.svrs.rs.gov.br/ws/recepcaoevento/recepcaoevento4.asmx",
    },
  },
};

export function resolveSefazEndpoint(params: {
  ufOrIbge: string;
  environment: NfeEnvironment;
  service: SefazServiceName;
  tpEmis?: number;
}): { authority: SefazAuthority; url: string; cUF: string; uf: string } {
  const meta = getUfFiscalMeta(params.ufOrIbge);
  const authority: SefazAuthority =
    params.tpEmis === 6
      ? "SVCAN"
      : params.tpEmis === 7
        ? "SVCRS"
        : meta.authority;

  const url = SEFAZ_ENDPOINTS[authority]?.[params.environment]?.[params.service];
  if (!url) {
    throw new Error(
      `Serviço ${params.service} não disponível para ${authority} (${meta.uf}) em ${params.environment}.`,
    );
  }

  return { authority, url, cUF: meta.cUF, uf: meta.uf };
}
