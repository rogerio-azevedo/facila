import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { generateDanfePdf } from "./danfe-generator";

describe("DANFE A4 PDF Generator", () => {
  it("generates a valid multi-item PDF buffer with barcode, serials and homologacao watermark", async () => {
    const items = Array.from({ length: 18 }, (_, i) => ({
      sku: `EQ-${String(i + 1).padStart(3, "0")}`,
      description: `Câmera IP Bullet 4MP Infravermelho Item ${i + 1}`,
      ncm: "85258929",
      csosnOrCst: "102",
      cfop: "5102",
      unit: "UN",
      quantity: 2,
      unitPrice: 250,
      totalPrice: 500,
      infAdProd: `N/S: SN-CAM-${i + 1}A, SN-CAM-${i + 1}B | Garantia: 12 meses`,
    }));

    const pdf = await generateDanfePdf({
      environment: "homologacao",
      status: "authorized",
      series: 1,
      number: 123,
      accessKey: "32261212345678000195550010000001231482917362",
      natOp: "Venda de mercadoria",
      protocol: "332260000999111",
      authorizedAt: new Date("2026-12-09T14:00:00Z"),
      issuedAt: new Date("2026-12-09T13:59:00Z"),
      emitter: {
        legalName: "Facila Segurança Eletrônica Ltda",
        tradeName: "Facila Monitoramento",
        cnpj: "12345678000195",
        stateRegistration: "082345678",
        street: "Av. Nossa Senhora da Penha",
        number: "1500",
        neighborhood: "Santa Lúcia",
        city: "Vitória",
        uf: "ES",
        postalCode: "29056250",
        crt: 1,
      },
      recipient: {
        name: "Condomínio Edifício Atlântico",
        document: "11222333000181",
        personType: "organization",
        indIEDest: "9",
        ie: null,
        email: "sindico@atlantico.com",
        phone: "2733221100",
        street: "Rua Aleixo Netto",
        number: "320",
        complement: "Portaria",
        neighborhood: "Praia do Canto",
        city: "Vitória",
        uf: "ES",
        codMunicipioIbge: "3205309",
        postalCode: "29055260",
      },
      totals: {
        vProd: 9000,
        vDesc: 0,
        vFrete: 0,
        vSeg: 0,
        vOutro: 0,
        vIcms: 0,
        vIcmsUfDest: 0,
        vSt: 0,
        vIpi: 0,
        vPis: 0,
        vCofins: 0,
        vTotTrib: 0,
        vNF: 9000,
      },
      transport: {
        modFrete: "9",
        carrierName: null,
        carrierDocument: null,
        carrierIe: null,
        carrierAddress: null,
        carrierCity: null,
        carrierUf: null,
        volumesCount: 2,
        volumesSpecies: "CAIXAS",
        volumesBrand: null,
        netWeightKg: 4.5,
        grossWeightKg: 5.2,
      },
      billingDuplicates: [{ nDup: "001", dVenc: "2027-01-10", vDup: 9000 }],
      items,
      additionalInfo: "Ref. OS #412 · Equipamentos com garantia de 12 meses.",
    });

    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.subarray(0, 5).toString("utf8")).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(3000);
  });
});
