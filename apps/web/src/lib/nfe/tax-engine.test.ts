import { describe, expect, it } from "vitest";

import {
  buildItemInfAdProd,
  calculateSimplesNfeTaxes,
  mapPaymentMethodToNfeTPag,
  resolveNfeCfop,
  resolveNfePaymentAndBilling,
} from "./tax-engine";

describe("NF-e 4.00 Simples Nacional / MEI tax engine", () => {
  it("resolves CFOP by operation type and destination (intra vs interstate)", () => {
    expect(resolveNfeCfop({ operationType: "comodato", idDest: 1 })).toBe("5908");
    expect(resolveNfeCfop({ operationType: "comodato", idDest: 2 })).toBe("6908");
    expect(resolveNfeCfop({ operationType: "warranty_shipment", idDest: 1 })).toBe("5915");
    expect(resolveNfeCfop({ operationType: "return", idDest: 2 })).toBe("6202");
    expect(
      resolveNfeCfop({
        operationType: "sale",
        idDest: 1,
        productCfopInternal: "5405",
      }),
    ).toBe("5405");
  });

  it("calculates exact Decimal totals, CSOSN 101 credit, and forces CSOSN 400 + tPag 90 for comodato", () => {
    const sale = calculateSimplesNfeTaxes({
      crt: 1,
      operationType: "sale",
      defaultCsosn: "101",
      defaultPisCst: "49",
      defaultCofinsCst: "49",
      pCredSn: 2.5,
      items: [
        {
          lineNumber: 1,
          sku: "CAM-IP-4MP",
          description: "Câmera IP Bullet 4MP",
          ncm: "85258929",
          cfop: "5102",
          unit: "UN",
          quantity: 3,
          unitPrice: 299.9,
          discount: 10,
          freight: 25,
          insurance: 0,
          other: 0,
          origin: 0,
          serialNumbers: ["SN001", "SN002", "SN003"],
          warrantyMonths: 12,
        },
      ],
    });

    // 3 * 299.90 = 899.70; vNF = 899.70 - 10 + 25 = 914.70; 2.5% of 914.70 = 22.87
    expect(sale.totals.vProd).toBe(899.7);
    expect(sale.totals.vNF).toBe(914.7);
    expect(sale.items[0]?.taxSnapshot.vCredIcmsSn).toBe(22.87);
    expect(sale.items[0]?.infAdProd).toBe("N/S: SN001, SN002, SN003 | Garantia: 12 meses");

    const comodato = calculateSimplesNfeTaxes({
      crt: 1,
      operationType: "comodato",
      defaultCsosn: "102",
      defaultPisCst: "49",
      defaultCofinsCst: "49",
      pCredSn: 0,
      items: [
        {
          lineNumber: 1,
          sku: "AMT-4010",
          description: "Central de Alarme Monitorada",
          ncm: "85311090",
          cfop: "5908",
          unit: "UN",
          quantity: 1,
          unitPrice: 550,
          discount: 0,
          freight: 0,
          insurance: 0,
          other: 0,
          origin: 0,
          serialNumbers: ["IMEI-9988"],
        },
      ],
    });

    expect(comodato.items[0]?.taxSnapshot.csosn).toBe("400");
    expect(mapPaymentMethodToNfeTPag("boleto", "comodato")).toBe("90");
    expect(mapPaymentMethodToNfeTPag("pix", "sale")).toBe("20");
    expect(buildItemInfAdProd({ serialNumbers: [], warrantyMonths: 0 })).toBeNull();
  });

  it("omits billing duplicates for cash/same-day 1x sales (Rejeição 853) and builds valid duplicates for deferred sales", () => {
    const sameDayBoleto = resolveNfePaymentAndBilling({
      operationType: "sale",
      paymentMethod: "boleto",
      installmentsCount: 1,
      vNF: 100,
      emissionDateYmd: "2026-12-10",
      candidateDuplicates: [{ dVenc: "2026-12-10", vDup: 100 }],
    });
    expect(sameDayBoleto.payments).toEqual([{ tPag: "15", vPag: 100, indPag: "0" }]);
    expect(sameDayBoleto.billingDuplicates).toEqual([]);

    const futureBoleto = resolveNfePaymentAndBilling({
      operationType: "sale",
      paymentMethod: "boleto",
      installmentsCount: 1,
      vNF: 100,
      emissionDateYmd: "2026-12-10",
      candidateDuplicates: [{ dVenc: "2026-12-20", vDup: 100 }],
    });
    expect(futureBoleto.payments).toEqual([{ tPag: "15", vPag: 100, indPag: "1" }]);
    expect(futureBoleto.billingDuplicates).toEqual([
      { nDup: "001", dVenc: "2026-12-20", vDup: 100 },
    ]);

    const multiInstallmentsWithPastDue = resolveNfePaymentAndBilling({
      operationType: "sale",
      paymentMethod: "credit_card",
      installmentsCount: 3,
      vNF: 100,
      emissionDateYmd: "2026-12-10",
      candidateDuplicates: [
        { dVenc: "2026-12-05", vDup: 33.33 },
        { dVenc: "2027-01-05", vDup: 33.33 },
        { dVenc: "2027-02-05", vDup: 33.33 },
      ],
    });
    expect(multiInstallmentsWithPastDue.payments).toEqual([
      { tPag: "03", vPag: 100, indPag: "1" },
    ]);
    expect(multiInstallmentsWithPastDue.billingDuplicates).toEqual([
      { nDup: "001", dVenc: "2026-12-10", vDup: 33.33 },
      { nDup: "002", dVenc: "2027-01-05", vDup: 33.33 },
      { nDup: "003", dVenc: "2027-02-05", vDup: 33.34 },
    ]);

    const otherPayment = resolveNfePaymentAndBilling({
      operationType: "sale",
      paymentMethod: "other",
      installmentsCount: 1,
      vNF: 50,
      emissionDateYmd: "2026-12-10",
      candidateDuplicates: [],
    });
    expect(otherPayment.payments).toEqual([
      { tPag: "99", vPag: 50, indPag: "0", xPag: "Outros meios de pagamento" },
    ]);
    expect(otherPayment.billingDuplicates).toEqual([]);
  });
});
