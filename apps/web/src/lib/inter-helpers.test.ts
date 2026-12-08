import { describe, expect, it } from "vitest";
import {
  buildInterContaCorrente,
  computeInterStatementWindow,
  computeReceivableNetBoletoAmount,
  findMatchingStatementTransactionForInterSettlement,
  findMatchingSyntheticSettlementForStatementEntry,
  formatLinhaDigitavel,
  isInterBankCode,
  maskInterWebhookUrl,
  normalizeInterPdfBuffer,
  normalizeInterWebhookEvent,
  parseInterAmount,
  resolveCanonicalInterWebhookUrl,
  resolveEffectiveStatementCutoffYmd,
  resolveInterPaymentMethod,
  shiftYmdDays,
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

  it("parses Inter monetary amounts from number and US/BR string formats", () => {
    expect(parseInterAmount(10)).toBe(10);
    expect(parseInterAmount("10.00")).toBe(10);
    expect(parseInterAmount("297,50")).toBe(297.5);
    expect(parseInterAmount("1.297,50")).toBe(1297.5);
    expect(parseInterAmount("1,297.50")).toBe(1297.5);
    expect(parseInterAmount("")).toBeUndefined();
    expect(parseInterAmount(null)).toBeUndefined();
    expect(parseInterAmount("invalido")).toBeUndefined();
    expect(resolveInterPaymentMethod("PIX")).toBe("pix");
    expect(resolveInterPaymentMethod("BOLETO")).toBe("boleto");
    expect(shiftYmdDays("2026-12-05", -7)).toBe("2026-11-28");
    expect(shiftYmdDays("2026-12-05", 1)).toBe("2026-12-06");
  });

  it("resolves canonical HTTPS webhook URL when apex redirects with HTTP 308 without leaking token", async () => {
    const probedUrls: string[] = [];
    const fakeFetch = (async (input: string | URL) => {
      const url = String(input);
      probedUrls.push(url);
      if (url.startsWith("https://facila.com.br/")) {
        return new Response(null, {
          status: 308,
          headers: {
            location: "https://www.facila.com.br/api/webhooks/inter/cobranca/probe",
          },
        });
      }
      return new Response(null, { status: 405 });
    }) as typeof fetch;

    const secretToken = "supersecrettoken1234567890";
    const resolved = await resolveCanonicalInterWebhookUrl(
      `https://facila.com.br/api/webhooks/inter/cobranca/${secretToken}`,
      fakeFetch,
    );

    expect(resolved).toEqual({
      url: `https://www.facila.com.br/api/webhooks/inter/cobranca/${secretToken}`,
      redirectedFrom: `https://facila.com.br/api/webhooks/inter/cobranca/${secretToken}`,
    });
    expect(probedUrls.every((u) => !u.includes(secretToken))).toBe(true);
    expect(
      maskInterWebhookUrl(`https://www.facila.com.br/api/webhooks/inter/cobranca/${secretToken}`),
    ).toBe("https://www.facila.com.br/api/webhooks/inter/cobranca/supe••••7890");
  });

  it("ignores unsafe redirects (path change or HTTP downgrade) when resolving webhook URL", async () => {
    const fakeFetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: "https://www.facila.com.br/login" },
      })) as unknown as typeof fetch;

    const candidate = "https://facila.com.br/api/webhooks/inter/cobranca/token123456789012";
    const resolved = await resolveCanonicalInterWebhookUrl(candidate, fakeFetch);
    expect(resolved).toEqual({ url: candidate, redirectedFrom: null });
  });

  it("matches existing weekend Inter statement entry to settlement without duplicating", () => {
    const statementRows = [
      {
        id: "tx-other",
        postedAtYmd: "2026-12-05",
        amount: 20000,
        description: "Pix recebido — PIX RECEBIDO - Cp :00815319-PVI TECNOLOGIA LTDA",
        documentNumber: null,
      },
      {
        id: "tx-joey",
        postedAtYmd: "2026-12-07",
        amount: 10,
        description: "Pix recebido — PIX RECEBIDO INTERNO - 00019 9898352 JOEY MIYASATO",
        documentNumber: null,
      },
    ];

    const matched = findMatchingStatementTransactionForInterSettlement(statementRows, {
      paymentDateYmd: "2026-12-05",
      receivedAmount: 10,
      clientName: "Joey Miyasato",
      nossoNumero: "90961412650",
      pixTxid: "368089891796496008000w3SPOJxc0cgDVQ",
    });

    expect(matched?.id).toBe("tx-joey");

    // Ambiguous duplicate statement rows must NOT be auto-matched
    const ambiguous = findMatchingStatementTransactionForInterSettlement(
      [
        statementRows[1]!,
        { ...statementRows[1]!, id: "tx-joey-2" },
      ],
      {
        paymentDateYmd: "2026-12-05",
        receivedAmount: 10,
        clientName: "Joey Miyasato",
      },
    );
    expect(ambiguous).toBeNull();
  });

  it("matches incoming statement entry to an already-created Inter webhook settlement", () => {
    const syntheticSettlements = [
      {
        id: "syn-1",
        paymentDateYmd: "2026-12-05",
        receivedAmount: 10,
        clientName: "Joey Miyasato",
        nossoNumero: "90961412650",
        pixTxid: "368089891796496008000w3SPOJxc0cgDVQ",
      },
    ];

    const matched = findMatchingSyntheticSettlementForStatementEntry(
      {
        postedAtYmd: "2026-12-07",
        amount: 10,
        description: "Pix recebido — PIX RECEBIDO INTERNO - 00019 9898352 JOEY MIYASATO",
        documentNumber: null,
      },
      syntheticSettlements,
    );

    expect(matched?.id).toBe("syn-1");
  });

  it("resolves effective statement cutoff preferring explicit config and falling back to opening balance", () => {
    expect(
      resolveEffectiveStatementCutoffYmd({
        statementSyncStartDateYmd: "2026-12-01",
        openingBalanceDateYmd: "2026-11-30",
      }),
    ).toBe("2026-12-01");

    expect(
      resolveEffectiveStatementCutoffYmd({
        statementSyncStartDateYmd: null,
        openingBalanceDateYmd: "2026-12-01",
      }),
    ).toBe("2026-12-01");

    expect(
      resolveEffectiveStatementCutoffYmd({
        statementSyncStartDateYmd: "2026-02-31",
        openingBalanceDateYmd: "2026-12-01",
      }),
    ).toBe("2026-12-01");

    expect(
      resolveEffectiveStatementCutoffYmd({
        statementSyncStartDateYmd: "",
        openingBalanceDateYmd: null,
      }),
    ).toBeNull();
  });

  it("clamps Inter statement sync window to cutoff date and skips future cutoffs", () => {
    // Rolling 30d from 2026-12-05 would start at 2026-11-05, but cutoff 2026-12-01 protects November
    expect(
      computeInterStatementWindow({
        todayBrazilYmd: "2026-12-05",
        days: 30,
        cutoffYmd: "2026-12-01",
      }),
    ).toEqual({
      dataInicio: "2026-12-01",
      dataFim: "2026-12-05",
      skippedWholeWindow: false,
    });

    // Cutoff older than rolling window keeps rolling start
    expect(
      computeInterStatementWindow({
        todayBrazilYmd: "2026-12-25",
        days: 15,
        cutoffYmd: "2026-12-01",
      }),
    ).toEqual({
      dataInicio: "2026-12-10",
      dataFim: "2026-12-25",
      skippedWholeWindow: false,
    });

    // Future cutoff skips statement query instead of sending dataInicio > dataFim
    expect(
      computeInterStatementWindow({
        todayBrazilYmd: "2026-12-05",
        days: 15,
        cutoffYmd: "2026-12-10",
      }),
    ).toEqual({
      dataInicio: "2026-12-10",
      dataFim: "2026-12-05",
      skippedWholeWindow: true,
    });

    // Without cutoff, clamps days to 90 max
    expect(
      computeInterStatementWindow({
        todayBrazilYmd: "2026-12-05",
        days: 120,
        cutoffYmd: null,
      }),
    ).toEqual({
      dataInicio: "2026-09-06",
      dataFim: "2026-12-05",
      skippedWholeWindow: false,
    });
  });
});
