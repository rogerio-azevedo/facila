import { describe, expect, it } from "vitest";
import {
  buildInterContaCorrente,
  computeReceivableNetBoletoAmount,
  formatLinhaDigitavel,
  isInterBankCode,
  normalizeInterPdfBuffer,
  normalizeInterWebhookEvent,
  validateInterChargeConstraints,
} from "./inter-helpers";

describe("inter-helpers", () => {
  it("normalizes Inter bank code and conta corrente", () => {
    expect(isInterBankCode("77")).toBe(true);
    expect(isInterBankCode("077")).toBe(true);
    expect(isInterBankCode("341")).toBe(false);
    expect(buildInterContaCorrente({ accountNumber: "00123456", accountDigit: "7" })).toBe(
      "1234567",
    );
  });

  it("computes net boleto amount deducting unconditional discount and fiscal withholdings", () => {
    expect(
      computeReceivableNetBoletoAmount({
        amount: "1000.00",
        unconditionalDiscount: "50.00",
        withheldTotal: "61.50",
      }),
    ).toBe(888.5);

    expect(
      computeReceivableNetBoletoAmount({
        amount: "100.00",
        unconditionalDiscount: "0",
        withheldTotal: null,
      }),
    ).toBe(100);
  });

  it("validates Inter min amount, past due date and 19h59 BRT same-day cutoff", () => {
    expect(
      validateInterChargeConstraints({
        amount: 2.49,
        dueDateYmd: "2026-12-10",
        todayBrazilYmd: "2026-12-01",
      }),
    ).toContain("R$ 2,50");

    expect(
      validateInterChargeConstraints({
        amount: 100,
        dueDateYmd: "2026-11-30",
        todayBrazilYmd: "2026-12-01",
      }),
    ).toContain("anterior");

    expect(
      validateInterChargeConstraints({
        amount: 100,
        dueDateYmd: "2026-12-01",
        todayBrazilYmd: "2026-12-01",
        brazilHour: 19,
        brazilMinute: 59,
      }),
    ).toContain("19h59");

    expect(
      validateInterChargeConstraints({
        amount: 100,
        dueDateYmd: "2026-12-01",
        todayBrazilYmd: "2026-12-01",
        brazilHour: 19,
        brazilMinute: 58,
      }),
    ).toBeNull();
  });

  it("decodes JSON base64 PDF response and formats 47-digit linha digitável", () => {
    const rawPdf = Buffer.from("%PDF-1.4\ntest");
    const wrapped = Buffer.from(JSON.stringify({ pdf: rawPdf.toString("base64") }));
    expect(normalizeInterPdfBuffer(wrapped).toString("utf8")).toBe("%PDF-1.4\ntest");
    expect(normalizeInterPdfBuffer(rawPdf).toString("utf8")).toBe("%PDF-1.4\ntest");

    const digits = "07790001161200000000012345678901234567890123456";
    expect(formatLinhaDigitavel(digits)).toBe(
      "07790.00116 12000.000000 12345.678901 2 34567890123456",
    );
  });

  it("normalizes nested Inter webhook payload with PIX origin", () => {
    const normalized = normalizeInterWebhookEvent({
      cobranca: {
        codigoSolicitacao: "abc-123",
        situacao: "RECEBIDO",
        valorTotalRecebido: "938.50",
        dataSituacao: "2026-11-30",
        origemRecebimento: "PIX",
      },
      boleto: {
        nossoNumero: "00998877",
      },
    });

    expect(normalized).toEqual({
      codigoSolicitacao: "abc-123",
      seuNumero: undefined,
      situacao: "RECEBIDO",
      dataPagamento: "2026-11-30",
      valorTotalRecebido: 938.5,
      nossoNumero: "00998877",
      paymentMethod: "pix",
    });
  });
});
