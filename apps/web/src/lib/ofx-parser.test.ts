import { describe, expect, it } from "vitest";

import { decodeOfxBuffer, parseOfxAmount, parseOfxDateYmd, parseOfxStatement } from "./ofx-parser";
import {
  findMatchingReconciliationRule,
  suggestReconciliationForTransaction,
  type OpenPayableCandidate,
  type OpenReceivableCandidate,
  type ReconciliationRuleCandidate,
} from "./reconciliation-matcher";

describe("ofx-parser", () => {
  it("interpreta OFX SGML v1 brasileiro com decimais por vírgula e sinais de débito", () => {
    const sgml = `
OFXHEADER:100
DATA:OFXSGML
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>077
<ACCTID>12345678
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260401000000[-3:BRT]
<DTEND>20260430235959[-3:BRT]
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260410120000[-3:BRT]
<TRNAMT>1.500,00
<FITID>INTER-001
<CHECKNUM>00123456
<NAME>PIX RECEBIDO
<MEMO>PIX RECEBIDO - CLIENTE ACME LTDA
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260412090000[-3:BRT]
<TRNAMT>89,90
<FITID>INTER-002
<MEMO>TARIFA MANUTENCAO CONTA &amp; BOLETO
</STMTTRN>
<STMTTRN>
<TRNTYPE>FEE
<DTPOSTED>20260415
<TRNAMT>-12.50
<FITID>INTER-003
<MEMO>IOF OPERACAO
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL>
<BALAMT>1397,60
<DTASOF>20260430
</LEDGERBAL>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>
`;

    const parsed = parseOfxStatement(sgml);

    expect(parsed.bankId).toBe("077");
    expect(parsed.accountId).toBe("12345678");
    expect(parsed.currency).toBe("BRL");
    expect(parsed.startDateYmd).toBe("2026-04-01");
    expect(parsed.endDateYmd).toBe("2026-04-30");
    expect(parsed.ledgerBalance).toBe(1397.6);
    expect(parsed.entries).toHaveLength(3);

    expect(parsed.entries[0]).toEqual({
      postedAtYmd: "2026-04-10",
      amount: 1500,
      description: "PIX RECEBIDO - CLIENTE ACME LTDA",
      documentNumber: "00123456",
      externalFitId: "ofx:INTER-001",
      trnType: "CREDIT",
    });

    // DEBIT positivo deve ser normalizado como negativo
    expect(parsed.entries[1]).toEqual({
      postedAtYmd: "2026-04-12",
      amount: -89.9,
      description: "TARIFA MANUTENCAO CONTA & BOLETO",
      documentNumber: null,
      externalFitId: "ofx:INTER-002",
      trnType: "DEBIT",
    });

    // FEE já negativo não sofre dupla negação
    expect(parsed.entries[2]?.amount).toBe(-12.5);
  });

  it("interpreta OFX XML v2 com tags de fechamento", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<OFX>
  <BANKTRANLIST>
    <STMTTRN>
      <TRNTYPE>XFER</TRNTYPE>
      <DTPOSTED>20260502</DTPOSTED>
      <TRNAMT>-2500.75</TRNAMT>
      <FITID>XML-99</FITID>
      <NAME>TED ENVIADA</NAME>
      <MEMO>FORNECEDOR CLOUD</MEMO>
    </STMTTRN>
  </BANKTRANLIST>
</OFX>`;

    const parsed = parseOfxStatement(xml);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0]).toMatchObject({
      postedAtYmd: "2026-05-02",
      amount: -2500.75,
      description: "TED ENVIADA — FORNECEDOR CLOUD",
      externalFitId: "ofx:XML-99",
    });
  });

  it("decodifica corretamente arquivos OFX em Windows-1252 com acentuação", () => {
    // "CHARSET:1252\n<MEMO>Tarifa manutenção — cobrança" com bytes Latin-1 (ç=0xE7, ã=0xE3)
    const rawBytes = new Uint8Array([
      ...Buffer.from("CHARSET:1252\n<MEMO>Tarifa manuten", "ascii"),
      0xe7,
      0xe3,
      ...Buffer.from("o", "ascii"),
    ]);

    const decoded = decodeOfxBuffer(rawBytes);
    expect(decoded).toContain("Tarifa manutenção");
  });

  it("valida formatos de data e valor OFX", () => {
    expect(parseOfxDateYmd("20260230")).toBeNull(); // 30 de fevereiro inválido
    expect(parseOfxDateYmd("20260228")).toBe("2026-02-28");
    expect(parseOfxAmount("1,234.56")).toBe(1234.56);
    expect(parseOfxAmount("-1.234,56")).toBe(-1234.56);
  });
});

describe("reconciliation-matcher", () => {
  const bankId = "bank-1";

  const receivables: OpenReceivableCandidate[] = [
    {
      id: "ar-1",
      clientName: "Acme Serviços",
      description: "Mensalidade 04/2026",
      netAmount: 938.5, // ex.: R$ 1000 bruto - R$ 61,50 retenções NFS-e
      remainingAmount: 938.5,
      dueDateYmd: "2026-04-10",
      nossoNumero: "0099887766",
      bankAccountId: bankId,
      categoryId: "cat-rev",
      costCenterId: "cc-1",
    },
    {
      id: "ar-2",
      clientName: "Beta Corp",
      description: "Consultoria Avulsa",
      netAmount: 2500,
      remainingAmount: 2500,
      dueDateYmd: "2026-04-15",
      nossoNumero: null,
      bankAccountId: bankId,
      categoryId: "cat-rev",
      costCenterId: null,
    },
  ];

  const payables: OpenPayableCandidate[] = [
    {
      id: "ap-1",
      supplierName: "Amazon Web Services",
      description: "Fatura Cloud Abril",
      remainingAmount: 420.35,
      dueDateYmd: "2026-04-12",
      documentNumber: "NF-88412",
      bankAccountId: bankId,
      categoryId: "cat-infra",
      costCenterId: "cc-tech",
    },
  ];

  const rules: ReconciliationRuleCandidate[] = [
    {
      id: "rule-1",
      bankAccountId: null,
      matchText: "tarifa boleto",
      direction: "debit",
      categoryId: "cat-bank-fee",
      costCenterId: null,
      supplierId: null,
      autoApply: true,
      priority: 10,
    },
  ];

  it("prioriza match por Nosso Número no crédito", () => {
    const suggestion = suggestReconciliationForTransaction({
      transaction: {
        bankAccountId: bankId,
        postedAtYmd: "2026-04-10",
        amount: 950.0, // inclui juros
        description: "LIQUIDACAO BOLETO 0099887766",
        documentNumber: null,
      },
      openReceivables: receivables,
      openPayables: payables,
      rules,
    });

    expect(suggestion).toMatchObject({
      kind: "receivable",
      confidence: "high",
      targetId: "ar-1",
    });
  });

  it("sugere CR por valor líquido pós-retenções (± R$ 0,05)", () => {
    const suggestion = suggestReconciliationForTransaction({
      transaction: {
        bankAccountId: bankId,
        postedAtYmd: "2026-04-11",
        amount: 938.5,
        description: "PIX RECEBIDO ACME",
        documentNumber: null,
      },
      openReceivables: receivables,
      openPayables: payables,
      rules,
    });

    expect(suggestion).toMatchObject({
      kind: "receivable",
      confidence: "high",
      targetId: "ar-1",
    });
  });

  it("sugere CP por valor exato no débito", () => {
    const suggestion = suggestReconciliationForTransaction({
      transaction: {
        bankAccountId: bankId,
        postedAtYmd: "2026-04-12",
        amount: -420.35,
        description: "PAGAMENTO BOLETO AWS",
        documentNumber: null,
      },
      openReceivables: receivables,
      openPayables: payables,
      rules,
    });

    expect(suggestion).toMatchObject({
      kind: "payable",
      confidence: "high",
      targetId: "ap-1",
    });
  });

  it("aplica fallback de regra ignorando acentos e caixa", () => {
    const rule = findMatchingReconciliationRule({
      bankAccountId: bankId,
      amount: -3.5,
      description: "TARIFA BOLÉTO COBRANÇA",
      rules,
    });
    expect(rule?.id).toBe("rule-1");

    const suggestion = suggestReconciliationForTransaction({
      transaction: {
        bankAccountId: bankId,
        postedAtYmd: "2026-04-14",
        amount: -3.5,
        description: "TARIFA BOLÉTO COBRANÇA",
        documentNumber: null,
      },
      openReceivables: receivables,
      openPayables: payables,
      rules,
    });

    expect(suggestion).toMatchObject({
      kind: "rule",
      ruleId: "rule-1",
      categoryId: "cat-bank-fee",
    });
  });
});
