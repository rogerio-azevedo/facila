import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  parseAuthorizationResponse,
  parseCadastroResponse,
  parseEventResponse,
  parseInutilizationResponse,
  parseProtocolConsultResponse,
  parseStatusServiceResponse,
  wrapConsCadPayloadForAuthority,
} from "./sefaz-gateway";

describe("SEFAZ Direct Gateway parsers", () => {
  it("parses NFeStatusServico4 (cStat 107)", () => {
    const xml = `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg><retConsStatServ versao="4.00"><tpAmb>2</tpAmb><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo><tMed>1</tMed></retConsStatServ></nfeResultMsg></soap:Body></soap:Envelope>`;
    const res = parseStatusServiceResponse(xml, "SVRS");
    expect(res.ok).toBe(true);
    expect(res.cStat).toBe("107");
    expect(res.tMed).toBe(1);
  });

  it("parses synchronous authorization (cStat 100) preserving raw protNFe XML", () => {
    const protNFe = `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>32261212345678000195550010000000011482917368</chNFe><dhRecbto>2026-12-09T10:05:00-03:00</dhRecbto><nProt>332260000123456</nProt><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo></infProt></protNFe>`;
    const xml = `<soap:Envelope><soap:Body><nfeResultMsg><retEnviNFe versao="4.00"><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${protNFe}</retEnviNFe></nfeResultMsg></soap:Body></soap:Envelope>`;
    const res = parseAuthorizationResponse(xml, "SVRS");
    expect(res.outcome).toBe("authorized");
    expect(res.protocol).toBe("332260000123456");
    expect(res.protNFeXml).toBe(protNFe);
  });

  it("parses duplicate (cStat 539), async receipt (cStat 103), event (135), inut (102) and cadastro (111)", () => {
    const dupXml = `<retEnviNFe><cStat>104</cStat><protNFe><infProt><cStat>539</cStat><xMotivo>Duplicidade de NF-e com diferenca na Chave de Acesso</xMotivo></infProt></protNFe></retEnviNFe>`;
    expect(parseAuthorizationResponse(dupXml, "SP").outcome).toBe("duplicate");

    const asyncXml = `<retEnviNFe><cStat>103</cStat><xMotivo>Lote recebido com sucesso</xMotivo><infRec><nRec>351000000123456</nRec></infRec></retEnviNFe>`;
    const asyncRes = parseAuthorizationResponse(asyncXml, "SP");
    expect(asyncRes.outcome).toBe("processing");
    expect(asyncRes.receiptNumber).toBe("351000000123456");

    const evtXml = `<retEnvEvento><cStat>128</cStat><retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo><nProt>135260000999888</nProt></infEvento></retEvento></retEnvEvento>`;
    const evtRes = parseEventResponse(evtXml, "SVRS");
    expect(evtRes.authorized).toBe(true);
    expect(evtRes.protocol).toBe("135260000999888");

    const inutXml = `<retInutNFe versao="4.00"><infInut><cStat>102</cStat><xMotivo>Inutilizacao de numero homologado</xMotivo><nProt>332260000777111</nProt></infInut></retInutNFe>`;
    expect(parseInutilizationResponse(inutXml, "SVRS").authorized).toBe(true);

    const consXml = `<retConsSitNFe><cStat>101</cStat><xMotivo>Cancelamento de NF-e homologado</xMotivo></retConsSitNFe>`;
    expect(parseProtocolConsultResponse(consXml, "SVRS").outcome).toBe("cancelled");

    const cadXml = `<retConsCad><infCons><cStat>111</cStat><xMotivo>Consulta cadastro com uma ocorrencia</xMotivo><infCad><IE>082345678</IE><cSit>1</cSit><xNome>EMPRESA TESTE LTDA</xNome></infCad></infCons></retConsCad>`;
    const cadRes = parseCadastroResponse(cadXml, "SVRS");
    expect(cadRes.ok).toBe(true);
    expect(cadRes.ie).toBe("082345678");
  });

  it("wraps ConsCad with inner nfeDadosMsg for SEFAZ-MT and prefers active IE when multiple infCad exist", () => {
    const consCad = `<ConsCad xmlns="http://www.portalfiscal.inf.br/nfe" versao="2.00"><infCons><xServ>CONS-CAD</xServ><UF>MT</UF><CNPJ>20698749000161</CNPJ></infCons></ConsCad>`;
    expect(wrapConsCadPayloadForAuthority("MT", consCad)).toBe(
      `<nfeDadosMsg>${consCad}</nfeDadosMsg>`,
    );
    expect(wrapConsCadPayloadForAuthority("SP", consCad)).toBe(consCad);

    const multiIeXml = `<retConsCad><infCons><cStat>112</cStat><xMotivo>Consulta cadastro com mais de uma ocorrencia</xMotivo><infCad><IE>130000001</IE><cSit>0</cSit><xNome>EMPRESA ANTIGA</xNome></infCad><infCad><IE>130000002</IE><cSit>1</cSit><xNome>EMPRESA ATIVA</xNome></infCad></infCons></retConsCad>`;
    const multiRes = parseCadastroResponse(multiIeXml, "MT");
    expect(multiRes.ok).toBe(true);
    expect(multiRes.ie).toBe("130000002");
    expect(multiRes.cSit).toBe("1");
  });
});
