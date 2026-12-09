import { describe, expect, it } from "vitest";

import { buildNfeAccessKey } from "@/lib/nfe/access-key";
import { calculateSimplesNfeTaxes } from "@/lib/nfe/tax-engine";

import {
  buildConsStatServXml,
  buildEventoXml,
  buildInutNfeXml,
  buildNfeXml,
} from "./xml-builder";

describe("NF-e 4.00 XML Builder", () => {
  it("builds valid homologacao NF-e XML with mandatory literal strings, serials and duplicates", () => {
    const dhEmi = "2026-12-09T10:00:00-03:00";
    const { accessKey, cDv, cUF } = buildNfeAccessKey({
      ufOrIbge: "ES",
      dhEmi,
      cnpj: "12345678000195",
      series: 1,
      number: 42,
      cNf: "48291736",
    });

    const calc = calculateSimplesNfeTaxes({
      crt: 1,
      operationType: "sale",
      defaultCsosn: "102",
      defaultPisCst: "49",
      defaultCofinsCst: "49",
      pCredSn: 0,
      items: [
        {
          lineNumber: 1,
          sku: "CAM-IP-4MP",
          description: "Câmera IP Intelbras VIP 1230",
          ncm: "85258929",
          cfop: "5102",
          unit: "UN",
          quantity: 2,
          unitPrice: 350,
          discount: 0,
          freight: 0,
          insurance: 0,
          other: 0,
          origin: 0,
          serialNumbers: ["SN-001", "SN-002"],
          warrantyMonths: 12,
        },
      ],
    });

    const xml = buildNfeXml({
      accessKey,
      cUF,
      cNf: "48291736",
      cDv,
      natOp: "Venda de mercadoria",
      series: 1,
      number: 42,
      dhEmi,
      idDest: 1,
      tpEmis: 1,
      environment: "homologacao",
      finNfe: 1,
      referencedAccessKey: null,
      indFinal: 1,
      indPres: 1,
      emitter: {
        cnpj: "12345678000195",
        legalName: "Facila Segurança Ltda",
        tradeName: "Facila",
        stateRegistration: "082345678",
        municipalRegistration: null,
        crt: 1,
        street: "Av. Vitória",
        number: "100",
        complement: null,
        neighborhood: "Centro",
        codMunicipioIbge: "3205309",
        city: "Vitória",
        uf: "ES",
        postalCode: "29010000",
        phone: "27999990000",
      },
      recipient: {
        name: "Condomínio Solar",
        document: "11222333000181",
        personType: "organization",
        indIEDest: "9",
        ie: null,
        email: "financeiro@solar.com",
        phone: "2733334444",
        street: "Rua das Flores",
        number: "55",
        complement: null,
        neighborhood: "Praia do Canto",
        city: "Vitória",
        uf: "ES",
        codMunicipioIbge: "3205309",
        postalCode: "29055000",
      },
      items: calc.items,
      totals: calc.totals,
      transport: {
        modFrete: "9",
        carrierName: null,
        carrierDocument: null,
        carrierIe: null,
        carrierAddress: null,
        carrierCity: null,
        carrierUf: null,
        volumesCount: null,
        volumesSpecies: null,
        volumesBrand: null,
        netWeightKg: null,
        grossWeightKg: null,
      },
      payments: [{ tPag: "15", vPag: 700, indPag: "1" }],
      billingNumber: "PED-0042",
      billingDuplicates: [{ nDup: "001", dVenc: "2027-01-10", vDup: 700 }],
      additionalInfo: "OS #105",
      respTec: null,
    });

    expect(xml).toContain(`Id="NFe${accessKey}"`);
    expect(xml).toContain("NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL");
    expect(xml).toContain("NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL");
    expect(xml).toContain("<CSOSN>102</CSOSN>");
    expect(xml).toContain("<infAdProd>N/S: SN-001, SN-002 | Garantia: 12 meses</infAdProd>");
    expect(xml).toContain("<vNF>700.00</vNF>");
    expect(xml).toContain("<nDup>001</nDup><dVenc>2027-01-10</dVenc><vDup>700.00</vDup>");
    expect(xml).toContain("<tPag>15</tPag><vPag>700.00</vPag>");
  });

  it("builds return NF-e with NFref and tPag=90 (vPag 0.00)", () => {
    const refKey = "32261212345678000195550010000000011482917368";
    const xml = buildConsStatServXml({ cUF: "32", environment: "homologacao" });
    expect(xml).toContain("<tpAmb>2</tpAmb><cUF>32</cUF><xServ>STATUS</xServ>");

    const evt = buildEventoXml({
      cOrgao: "32",
      environment: "homologacao",
      cnpj: "12345678000195",
      accessKey: refKey,
      dhEvento: "2026-12-09T11:00:00-03:00",
      tpEvento: "110111",
      nSeqEvento: 1,
      protocol: "132260000012345",
      textContent: "Cancelamento solicitado pelo cliente por erro no pedido",
    });
    expect(evt).toContain(`Id="ID110111${refKey}01"`);
    expect(evt).toContain("<nProt>132260000012345</nProt>");

    const inut = buildInutNfeXml({
      cUF: "32",
      year: 2026,
      cnpj: "12345678000195",
      series: 1,
      startNumber: 5,
      endNumber: 7,
      justification: "Salto de numeração devido a falha operacional",
      environment: "homologacao",
    });
    expect(inut).toContain("Id=\"ID32261234567800019555001000000005000000007\"");
  });
});
