import type {
  NfeBillingDuplicate,
  NfePaymentEntry,
  NfeRecipientSnapshot,
  NfeTotalsSnapshot,
  NfeTransportSnapshot,
} from "@/server/db/schema";
import type { TaxCalculatedItem } from "@/lib/nfe/tax-engine";
import type { NfeEnvironment } from "@/lib/nfe/uf-ibge";

const NFE_NAMESPACE = "http://www.portalfiscal.inf.br/nfe";
const HOMOLOG_DEST_NAME =
  "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";
const HOMOLOG_FIRST_ITEM_DESC =
  "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL";

// Texto padrão do campo xCondUso exigido pelo schema e110110_v1.00.xsd (MOC SEFAZ)
const CCE_COND_USO = [
  "A Carta de Correcao e disciplinada pelo paragrafo 1o-A do art. 7o",
  "do Convenio S/N, de 15 de dezembro de 1970 e pode ser utilizada",
  "para regularizacao de erro ocorrido na emissao de documento fiscal,",
  "desde que o erro nao esteja relacionado com: I - as variaveis que",
  "determinam o valor do imposto tais como: base de calculo, aliquota,",
  "diferenca de preco, quantidade, valor da operacao ou da prestacao;",
  "II - a correcao de dados cadastrais que implique mudanca do remetente",
  "ou do destinatario; III - a data de emissao ou de saida.",
].join(" ");

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeXmlText(value: string, maxLen: number): string {
  return value
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, maxLen);
}

function digitsOnly(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function fmt2(n: number): string {
  return n.toFixed(2);
}

function fmt3(n: number): string {
  return n.toFixed(3);
}

function fmt4(n: number): string {
  return n.toFixed(4);
}

function tpAmbOf(env: NfeEnvironment): "1" | "2" {
  return env === "producao" ? "1" : "2";
}

function stripXmlHeader(xml: string): string {
  return xml.replace(/^\s*<\?xml[^?]*\?>\s*/i, "").trim();
}

export type NfeEmitterInput = {
  cnpj: string;
  legalName: string;
  tradeName: string | null;
  stateRegistration: string;
  municipalRegistration: string | null;
  crt: number;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  codMunicipioIbge: string;
  city: string;
  uf: string;
  postalCode: string;
  phone: string | null;
};

export type NfeRespTecInput = {
  cnpj: string;
  contact: string;
  email: string;
  phone: string;
};

export type BuildNfeXmlInput = {
  accessKey: string;
  cUF: string;
  cNf: string;
  cDv: string;
  natOp: string;
  series: number;
  number: number;
  dhEmi: string;
  idDest: 1 | 2 | 3;
  tpEmis: number;
  environment: NfeEnvironment;
  finNfe: 1 | 2 | 3 | 4;
  referencedAccessKey: string | null;
  indFinal: 0 | 1;
  indPres: number;
  emitter: NfeEmitterInput;
  recipient: NfeRecipientSnapshot;
  items: TaxCalculatedItem[];
  totals: NfeTotalsSnapshot;
  transport: NfeTransportSnapshot | null;
  payments: NfePaymentEntry[];
  billingNumber: string | null;
  billingDuplicates: NfeBillingDuplicate[];
  additionalInfo: string | null;
  respTec: NfeRespTecInput | null;
};

function renderIcmsSimpleTag(item: TaxCalculatedItem): string {
  const orig = String(item.taxSnapshot.origin);
  const csosn = item.taxSnapshot.csosn ?? "102";

  if (csosn === "101") {
    return (
      `<ICMS><ICMSSN101>` +
      `<orig>${orig}</orig>` +
      `<CSOSN>101</CSOSN>` +
      `<pCredSN>${fmt2(item.taxSnapshot.pCredSn)}</pCredSN>` +
      `<vCredICMSSN>${fmt2(item.taxSnapshot.vCredIcmsSn)}</vCredICMSSN>` +
      `</ICMSSN101></ICMS>`
    );
  }

  if (csosn === "500") {
    return `<ICMS><ICMSSN500><orig>${orig}</orig><CSOSN>500</CSOSN></ICMSSN500></ICMS>`;
  }

  if (csosn === "900") {
    return `<ICMS><ICMSSN900><orig>${orig}</orig><CSOSN>900</CSOSN></ICMSSN900></ICMS>`;
  }

  // 102, 103, 300, 400
  return `<ICMS><ICMSSN102><orig>${orig}</orig><CSOSN>${csosn}</CSOSN></ICMSSN102></ICMS>`;
}

function renderPisTag(cst: string): string {
  if (["04", "05", "06", "07", "08", "09"].includes(cst)) {
    return `<PIS><PISNT><CST>${cst}</CST></PISNT></PIS>`;
  }
  return (
    `<PIS><PISOutr>` +
    `<CST>${cst}</CST>` +
    `<vBC>0.00</vBC>` +
    `<pPIS>0.00</pPIS>` +
    `<vPIS>0.00</vPIS>` +
    `</PISOutr></PIS>`
  );
}

function renderCofinsTag(cst: string): string {
  if (["04", "05", "06", "07", "08", "09"].includes(cst)) {
    return `<COFINS><COFINSNT><CST>${cst}</CST></COFINSNT></COFINS>`;
  }
  return (
    `<COFINS><COFINSOutr>` +
    `<CST>${cst}</CST>` +
    `<vBC>0.00</vBC>` +
    `<pCOFINS>0.00</pCOFINS>` +
    `<vCOFINS>0.00</vCOFINS>` +
    `</COFINSOutr></COFINS>`
  );
}

export function buildNfeXml(input: BuildNfeXmlInput): string {
  const isHomolog = input.environment === "homologacao";
  const tpAmb = tpAmbOf(input.environment);

  const emitCnpj = digitsOnly(input.emitter.cnpj).padStart(14, "0");
  const emitIe = digitsOnly(input.emitter.stateRegistration);
  const emitCep = digitsOnly(input.emitter.postalCode).padStart(8, "0");
  const emitPhone = digitsOnly(input.emitter.phone);

  const destDoc = digitsOnly(input.recipient.document);
  const destIsCnpj = destDoc.length === 14;
  const destName = isHomolog
    ? HOMOLOG_DEST_NAME
    : sanitizeXmlText(input.recipient.name, 60);
  const destCep = digitsOnly(input.recipient.postalCode).padStart(8, "0");
  const destPhone = digitsOnly(input.recipient.phone);
  const destIe = digitsOnly(input.recipient.ie);

  const nfRefXml =
    input.referencedAccessKey && input.referencedAccessKey.length === 44
      ? `<NFref><refNFe>${input.referencedAccessKey}</refNFe></NFref>`
      : "";

  const ideXml =
    `<ide>` +
    `<cUF>${input.cUF}</cUF>` +
    `<cNF>${input.cNf}</cNF>` +
    `<natOp>${escapeXml(sanitizeXmlText(input.natOp, 60))}</natOp>` +
    `<mod>55</mod>` +
    `<serie>${input.series}</serie>` +
    `<nNF>${input.number}</nNF>` +
    `<dhEmi>${input.dhEmi}</dhEmi>` +
    `<tpNF>1</tpNF>` +
    `<idDest>${input.idDest}</idDest>` +
    `<cMunFG>${digitsOnly(input.emitter.codMunicipioIbge).padStart(7, "0")}</cMunFG>` +
    `<tpImp>1</tpImp>` +
    `<tpEmis>${input.tpEmis}</tpEmis>` +
    `<cDV>${input.cDv}</cDV>` +
    `<tpAmb>${tpAmb}</tpAmb>` +
    `<finNFe>${input.finNfe}</finNFe>` +
    `<indFinal>${input.indFinal}</indFinal>` +
    `<indPres>${input.indPres}</indPres>` +
    `<procEmi>0</procEmi>` +
    `<verProc>Facila ERP 1.0</verProc>` +
    nfRefXml +
    `</ide>`;

  const emitXml =
    `<emit>` +
    `<CNPJ>${emitCnpj}</CNPJ>` +
    `<xNome>${escapeXml(sanitizeXmlText(input.emitter.legalName, 60))}</xNome>` +
    (input.emitter.tradeName?.trim()
      ? `<xFant>${escapeXml(sanitizeXmlText(input.emitter.tradeName, 60))}</xFant>`
      : "") +
    `<enderEmit>` +
    `<xLgr>${escapeXml(sanitizeXmlText(input.emitter.street, 60))}</xLgr>` +
    `<nro>${escapeXml(sanitizeXmlText(input.emitter.number || "S/N", 60))}</nro>` +
    (input.emitter.complement?.trim()
      ? `<xCpl>${escapeXml(sanitizeXmlText(input.emitter.complement, 60))}</xCpl>`
      : "") +
    `<xBairro>${escapeXml(sanitizeXmlText(input.emitter.neighborhood, 60))}</xBairro>` +
    `<cMun>${digitsOnly(input.emitter.codMunicipioIbge).padStart(7, "0")}</cMun>` +
    `<xMun>${escapeXml(sanitizeXmlText(input.emitter.city, 60))}</xMun>` +
    `<UF>${input.emitter.uf.toUpperCase()}</UF>` +
    `<CEP>${emitCep}</CEP>` +
    `<cPais>1058</cPais>` +
    `<xPais>BRASIL</xPais>` +
    (emitPhone.length >= 6 ? `<fone>${emitPhone.slice(0, 14)}</fone>` : "") +
    `</enderEmit>` +
    `<IE>${emitIe}</IE>` +
    `<CRT>${input.emitter.crt}</CRT>` +
    `</emit>`;

  const destXml =
    `<dest>` +
    (destIsCnpj ? `<CNPJ>${destDoc}</CNPJ>` : `<CPF>${destDoc.padStart(11, "0")}</CPF>`) +
    `<xNome>${escapeXml(destName)}</xNome>` +
    `<enderDest>` +
    `<xLgr>${escapeXml(sanitizeXmlText(input.recipient.street, 60))}</xLgr>` +
    `<nro>${escapeXml(sanitizeXmlText(input.recipient.number || "S/N", 60))}</nro>` +
    (input.recipient.complement?.trim()
      ? `<xCpl>${escapeXml(sanitizeXmlText(input.recipient.complement, 60))}</xCpl>`
      : "") +
    `<xBairro>${escapeXml(sanitizeXmlText(input.recipient.neighborhood, 60))}</xBairro>` +
    `<cMun>${digitsOnly(input.recipient.codMunicipioIbge).padStart(7, "0")}</cMun>` +
    `<xMun>${escapeXml(sanitizeXmlText(input.recipient.city, 60))}</xMun>` +
    `<UF>${input.recipient.uf.toUpperCase()}</UF>` +
    `<CEP>${destCep}</CEP>` +
    `<cPais>1058</cPais>` +
    `<xPais>BRASIL</xPais>` +
    (destPhone.length >= 6 ? `<fone>${destPhone.slice(0, 14)}</fone>` : "") +
    `</enderDest>` +
    `<indIEDest>${input.recipient.indIEDest}</indIEDest>` +
    (input.recipient.indIEDest === "1" && destIe ? `<IE>${destIe}</IE>` : "") +
    (input.recipient.email?.trim()
      ? `<email>${escapeXml(sanitizeXmlText(input.recipient.email, 60))}</email>`
      : "") +
    `</dest>`;

  const detXml = input.items
    .map((item, idx) => {
      const nItem = item.lineNumber || idx + 1;
      const ean =
        item.gtin && /^\d{8}$|^\d{12,14}$/.test(item.gtin.trim())
          ? item.gtin.trim()
          : "SEM GTIN";
      const xProd =
        isHomolog && nItem === 1
          ? HOMOLOG_FIRST_ITEM_DESC
          : sanitizeXmlText(item.description, 120);
      const ncm = digitsOnly(item.ncm).padStart(8, "0").slice(0, 8);
      const cest = digitsOnly(item.cest);
      const unit = sanitizeXmlText(item.unit || "UN", 6).toUpperCase();

      return (
        `<det nItem="${nItem}">` +
        `<prod>` +
        `<cProd>${escapeXml(sanitizeXmlText(item.sku, 60))}</cProd>` +
        `<cEAN>${ean}</cEAN>` +
        `<xProd>${escapeXml(xProd)}</xProd>` +
        `<NCM>${ncm}</NCM>` +
        (cest.length === 7 ? `<CEST>${cest}</CEST>` : "") +
        `<CFOP>${digitsOnly(item.cfop).slice(0, 4)}</CFOP>` +
        `<uCom>${escapeXml(unit)}</uCom>` +
        `<qCom>${fmt4(item.quantity)}</qCom>` +
        `<vUnCom>${fmt4(item.unitPrice)}</vUnCom>` +
        `<vProd>${fmt2(item.totalPrice)}</vProd>` +
        `<cEANTrib>${ean}</cEANTrib>` +
        `<uTrib>${escapeXml(unit)}</uTrib>` +
        `<qTrib>${fmt4(item.quantity)}</qTrib>` +
        `<vUnTrib>${fmt4(item.unitPrice)}</vUnTrib>` +
        (item.freight > 0 ? `<vFrete>${fmt2(item.freight)}</vFrete>` : "") +
        (item.insurance > 0 ? `<vSeg>${fmt2(item.insurance)}</vSeg>` : "") +
        (item.discount > 0 ? `<vDesc>${fmt2(item.discount)}</vDesc>` : "") +
        (item.other > 0 ? `<vOutro>${fmt2(item.other)}</vOutro>` : "") +
        `<indTot>1</indTot>` +
        `</prod>` +
        `<imposto>` +
        renderIcmsSimpleTag(item) +
        renderPisTag(item.taxSnapshot.pisCst) +
        renderCofinsTag(item.taxSnapshot.cofinsCst) +
        `</imposto>` +
        (item.infAdProd?.trim()
          ? `<infAdProd>${escapeXml(sanitizeXmlText(item.infAdProd, 500))}</infAdProd>`
          : "") +
        `</det>`
      );
    })
    .join("");

  const t = input.totals;
  const totalXml =
    `<total><ICMSTot>` +
    `<vBC>0.00</vBC>` +
    `<vICMS>${fmt2(t.vIcms)}</vICMS>` +
    `<vICMSDeson>0.00</vICMSDeson>` +
    `<vFCP>0.00</vFCP>` +
    `<vBCST>0.00</vBCST>` +
    `<vST>${fmt2(t.vSt)}</vST>` +
    `<vFCPST>0.00</vFCPST>` +
    `<vFCPSTRet>0.00</vFCPSTRet>` +
    `<vProd>${fmt2(t.vProd)}</vProd>` +
    `<vFrete>${fmt2(t.vFrete)}</vFrete>` +
    `<vSeg>${fmt2(t.vSeg)}</vSeg>` +
    `<vDesc>${fmt2(t.vDesc)}</vDesc>` +
    `<vII>0.00</vII>` +
    `<vIPI>${fmt2(t.vIpi)}</vIPI>` +
    `<vIPIDevol>0.00</vIPIDevol>` +
    `<vPIS>${fmt2(t.vPis)}</vPIS>` +
    `<vCOFINS>${fmt2(t.vCofins)}</vCOFINS>` +
    `<vOutro>${fmt2(t.vOutro)}</vOutro>` +
    `<vNF>${fmt2(t.vNF)}</vNF>` +
    `</ICMSTot></total>`;

  const tr = input.transport;
  const modFrete = tr?.modFrete ?? "9";
  let transportaXml = "";
  if (tr?.carrierName?.trim()) {
    const carrierDoc = digitsOnly(tr.carrierDocument);
    transportaXml =
      `<transporta>` +
      (carrierDoc.length === 14
        ? `<CNPJ>${carrierDoc}</CNPJ>`
        : carrierDoc.length === 11
          ? `<CPF>${carrierDoc}</CPF>`
          : "") +
      `<xNome>${escapeXml(sanitizeXmlText(tr.carrierName, 60))}</xNome>` +
      (digitsOnly(tr.carrierIe) ? `<IE>${digitsOnly(tr.carrierIe)}</IE>` : "") +
      (tr.carrierAddress?.trim()
        ? `<xEnder>${escapeXml(sanitizeXmlText(tr.carrierAddress, 60))}</xEnder>`
        : "") +
      (tr.carrierCity?.trim()
        ? `<xMun>${escapeXml(sanitizeXmlText(tr.carrierCity, 60))}</xMun>`
        : "") +
      (tr.carrierUf?.trim() ? `<UF>${tr.carrierUf.toUpperCase().slice(0, 2)}</UF>` : "") +
      `</transporta>`;
  }

  let volXml = "";
  if (
    tr &&
    (tr.volumesCount ||
      tr.volumesSpecies ||
      tr.volumesBrand ||
      tr.netWeightKg ||
      tr.grossWeightKg)
  ) {
    volXml =
      `<vol>` +
      (tr.volumesCount ? `<qVol>${tr.volumesCount}</qVol>` : "") +
      (tr.volumesSpecies?.trim()
        ? `<esp>${escapeXml(sanitizeXmlText(tr.volumesSpecies, 60))}</esp>`
        : "") +
      (tr.volumesBrand?.trim()
        ? `<marca>${escapeXml(sanitizeXmlText(tr.volumesBrand, 60))}</marca>`
        : "") +
      (tr.netWeightKg ? `<pesoL>${fmt3(tr.netWeightKg)}</pesoL>` : "") +
      (tr.grossWeightKg ? `<pesoB>${fmt3(tr.grossWeightKg)}</pesoB>` : "") +
      `</vol>`;
  }

  const transpXml = `<transp><modFrete>${modFrete}</modFrete>${transportaXml}${volXml}</transp>`;

  const pagEntries =
    input.payments.length > 0
      ? input.payments
      : [{ tPag: "90", vPag: 0 }];

  // Regra SEFAZ 853 (NT 2025.001): grupo <cobr> só pode ser informado em pagamento a prazo (indPag=1)
  const hasDeferredPayment = pagEntries.some((p) => p.indPag === "1");

  let cobrXml = "";
  if (hasDeferredPayment && input.billingDuplicates.length > 0 && t.vNF > 0) {
    const nFat = sanitizeXmlText(input.billingNumber || String(input.number), 60);
    const dupsXml = input.billingDuplicates
      .map(
        (d, idx) =>
          `<dup>` +
          `<nDup>${escapeXml(d.nDup || String(idx + 1).padStart(3, "0"))}</nDup>` +
          `<dVenc>${d.dVenc}</dVenc>` +
          `<vDup>${fmt2(d.vDup)}</vDup>` +
          `</dup>`,
      )
      .join("");
    cobrXml =
      `<cobr>` +
      `<fat>` +
      `<nFat>${escapeXml(nFat)}</nFat>` +
      `<vOrig>${fmt2(t.vProd + t.vFrete + t.vSeg + t.vOutro)}</vOrig>` +
      `<vDesc>${fmt2(t.vDesc)}</vDesc>` +
      `<vLiq>${fmt2(t.vNF)}</vLiq>` +
      `</fat>` +
      dupsXml +
      `</cobr>`;
  }

  const pagXml =
    `<pag>` +
    pagEntries
      .map((p) => {
        const isSemPag = p.tPag === "90";
        const needsCardGroup = ["03", "04", "17"].includes(p.tPag);
        return (
          `<detPag>` +
          (p.indPag && !isSemPag ? `<indPag>${p.indPag}</indPag>` : "") +
          `<tPag>${p.tPag}</tPag>` +
          (p.tPag === "99"
            ? `<xPag>${escapeXml(sanitizeXmlText(p.xPag || "Outros meios de pagamento", 60))}</xPag>`
            : "") +
          `<vPag>${isSemPag ? "0.00" : fmt2(p.vPag)}</vPag>` +
          (needsCardGroup ? `<card><tpIntegra>2</tpIntegra></card>` : "") +
          `</detPag>`
        );
      })
      .join("") +
    `</pag>`;

  const infAdicXml = input.additionalInfo?.trim()
    ? `<infAdic><infCpl>${escapeXml(sanitizeXmlText(input.additionalInfo, 4000))}</infCpl></infAdic>`
    : "";

  const respTecXml = input.respTec
    ? `<infRespTec>` +
      `<CNPJ>${digitsOnly(input.respTec.cnpj).padStart(14, "0")}</CNPJ>` +
      `<xContato>${escapeXml(sanitizeXmlText(input.respTec.contact, 60))}</xContato>` +
      `<email>${escapeXml(sanitizeXmlText(input.respTec.email, 60))}</email>` +
      `<fone>${digitsOnly(input.respTec.phone).slice(0, 14)}</fone>` +
      `</infRespTec>`
    : "";

  return (
    `<NFe xmlns="${NFE_NAMESPACE}">` +
    `<infNFe Id="NFe${input.accessKey}" versao="4.00">` +
    ideXml +
    emitXml +
    destXml +
    detXml +
    totalXml +
    transpXml +
    cobrXml +
    pagXml +
    infAdicXml +
    respTecXml +
    `</infNFe>` +
    `</NFe>`
  );
}

export function buildEnviNfeXml(params: {
  idLote: string;
  signedNfeXml: string;
  indSinc?: "0" | "1";
}): string {
  return (
    `<enviNFe xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    `<idLote>${digitsOnly(params.idLote).slice(0, 15) || "1"}</idLote>` +
    `<indSinc>${params.indSinc ?? "1"}</indSinc>` +
    stripXmlHeader(params.signedNfeXml) +
    `</enviNFe>`
  );
}

export function buildConsStatServXml(params: {
  cUF: string;
  environment: NfeEnvironment;
}): string {
  return (
    `<consStatServ xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    `<tpAmb>${tpAmbOf(params.environment)}</tpAmb>` +
    `<cUF>${params.cUF}</cUF>` +
    `<xServ>STATUS</xServ>` +
    `</consStatServ>`
  );
}

export function buildConsSitNfeXml(params: {
  accessKey: string;
  environment: NfeEnvironment;
}): string {
  return (
    `<consSitNFe xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    `<tpAmb>${tpAmbOf(params.environment)}</tpAmb>` +
    `<xServ>CONSULTAR</xServ>` +
    `<chNFe>${digitsOnly(params.accessKey)}</chNFe>` +
    `</consSitNFe>`
  );
}

export function buildConsReciNfeXml(params: {
  receiptNumber: string;
  environment: NfeEnvironment;
}): string {
  return (
    `<consReciNFe xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    `<tpAmb>${tpAmbOf(params.environment)}</tpAmb>` +
    `<nRec>${digitsOnly(params.receiptNumber)}</nRec>` +
    `</consReciNFe>`
  );
}

export function buildEventoXml(params: {
  cOrgao: string;
  environment: NfeEnvironment;
  cnpj: string;
  accessKey: string;
  dhEvento: string;
  tpEvento: "110111" | "110110";
  nSeqEvento: number;
  protocol?: string;
  textContent: string;
}): string {
  const seqStr = String(params.nSeqEvento).padStart(2, "0");
  const id = `ID${params.tpEvento}${params.accessKey}${seqStr}`;
  const cleanCnpj = digitsOnly(params.cnpj).padStart(14, "0");

  const detEvento =
    params.tpEvento === "110111"
      ? `<detEvento versao="1.00">` +
        `<descEvento>Cancelamento</descEvento>` +
        `<nProt>${digitsOnly(params.protocol)}</nProt>` +
        `<xJust>${escapeXml(sanitizeXmlText(params.textContent, 255))}</xJust>` +
        `</detEvento>`
      : `<detEvento versao="1.00">` +
        `<descEvento>Carta de Correcao</descEvento>` +
        `<xCorrecao>${escapeXml(sanitizeXmlText(params.textContent, 1000))}</xCorrecao>` +
        `<xCondUso>${escapeXml(CCE_COND_USO)}</xCondUso>` +
        `</detEvento>`;

  return (
    `<evento xmlns="${NFE_NAMESPACE}" versao="1.00">` +
    `<infEvento Id="${id}">` +
    `<cOrgao>${params.cOrgao}</cOrgao>` +
    `<tpAmb>${tpAmbOf(params.environment)}</tpAmb>` +
    `<CNPJ>${cleanCnpj}</CNPJ>` +
    `<chNFe>${params.accessKey}</chNFe>` +
    `<dhEvento>${params.dhEvento}</dhEvento>` +
    `<tpEvento>${params.tpEvento}</tpEvento>` +
    `<nSeqEvento>${params.nSeqEvento}</nSeqEvento>` +
    `<verEvento>1.00</verEvento>` +
    detEvento +
    `</infEvento>` +
    `</evento>`
  );
}

export function buildEnvEventoXml(params: {
  idLote: string;
  signedEventoXml: string;
}): string {
  return (
    `<envEvento xmlns="${NFE_NAMESPACE}" versao="1.00">` +
    `<idLote>${digitsOnly(params.idLote).slice(0, 15) || "1"}</idLote>` +
    stripXmlHeader(params.signedEventoXml) +
    `</envEvento>`
  );
}

export function buildInutNfeXml(params: {
  cUF: string;
  year: number;
  cnpj: string;
  model?: string;
  series: number;
  startNumber: number;
  endNumber: number;
  justification: string;
  environment: NfeEnvironment;
}): string {
  const year2 = String(params.year).slice(-2).padStart(2, "0");
  const cnpj = digitsOnly(params.cnpj).padStart(14, "0");
  const mod = (params.model ?? "55").padStart(2, "0");
  const serie3 = String(params.series).padStart(3, "0");
  const nIni9 = String(params.startNumber).padStart(9, "0");
  const nFin9 = String(params.endNumber).padStart(9, "0");
  const id = `ID${params.cUF}${year2}${cnpj}${mod}${serie3}${nIni9}${nFin9}`;

  return (
    `<inutNFe xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    `<infInut Id="${id}">` +
    `<tpAmb>${tpAmbOf(params.environment)}</tpAmb>` +
    `<xServ>INUTILIZAR</xServ>` +
    `<cUF>${params.cUF}</cUF>` +
    `<ano>${year2}</ano>` +
    `<CNPJ>${cnpj}</CNPJ>` +
    `<mod>${mod}</mod>` +
    `<serie>${params.series}</serie>` +
    `<nNFIni>${params.startNumber}</nNFIni>` +
    `<nNFFin>${params.endNumber}</nNFFin>` +
    `<xJust>${escapeXml(sanitizeXmlText(params.justification, 255))}</xJust>` +
    `</infInut>` +
    `</inutNFe>`
  );
}

export function buildConsCadXml(params: { uf: string; cnpj: string }): string {
  return (
    `<ConsCad xmlns="${NFE_NAMESPACE}" versao="2.00">` +
    `<infCons>` +
    `<xServ>CONS-CAD</xServ>` +
    `<UF>${params.uf.toUpperCase()}</UF>` +
    `<CNPJ>${digitsOnly(params.cnpj).padStart(14, "0")}</CNPJ>` +
    `</infCons>` +
    `</ConsCad>`
  );
}

export function buildNfeProcXml(params: {
  signedNfeXml: string;
  protNFeXml: string;
}): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<nfeProc xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    stripXmlHeader(params.signedNfeXml) +
    stripXmlHeader(params.protNFeXml) +
    `</nfeProc>`
  );
}

export function buildProcEventoNfeXml(params: {
  signedEventoXml: string;
  retEventoXml: string;
}): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<procEventoNFe xmlns="${NFE_NAMESPACE}" versao="1.00">` +
    stripXmlHeader(params.signedEventoXml) +
    stripXmlHeader(params.retEventoXml) +
    `</procEventoNFe>`
  );
}

export function buildProcInutNfeXml(params: {
  signedInutXml: string;
  retInutXml: string;
}): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<ProcInutNFe xmlns="${NFE_NAMESPACE}" versao="4.00">` +
    stripXmlHeader(params.signedInutXml) +
    stripXmlHeader(params.retInutXml) +
    `</ProcInutNFe>`
  );
}
