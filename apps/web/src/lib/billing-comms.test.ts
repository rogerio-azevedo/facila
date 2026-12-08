import { describe, expect, it } from "vitest";

import {
  buildPublicInvoiceUrl,
  buildWhatsappBillingMessage,
  buildWhatsappWebUrl,
  normalizeBrazilianWhatsappPhone,
  renderBillingEmailContent,
  resolveClientBillingRecipients,
  resolveDunningKindForReceivable,
} from "./billing-comms";

describe("billing-comms", () => {
  it("resolve destinatários priorizando billingEmails e financialEmail sem duplicar", () => {
    expect(
      resolveClientBillingRecipients({
        billingEmails: ["fin@acme.com", "FIN@acme.com", "contas@acme.com"],
        financialEmail: "fin@acme.com",
        email: "contato@acme.com",
      }),
    ).toEqual(["fin@acme.com", "contas@acme.com"]);

    // Fallback para email geral quando não há e-mails financeiros
    expect(
      resolveClientBillingRecipients({
        billingEmails: [],
        financialEmail: null,
        email: "contato@acme.com",
      }),
    ).toEqual(["contato@acme.com"]);
  });

  it("classifica corretamente os disparos da régua de cobrança (D-3, D0, D+3/7/15)", () => {
    expect(
      resolveDunningKindForReceivable({
        dueDateYmd: "2026-05-10",
        todayYmd: "2026-05-07",
        daysBefore: [3],
        daysAfter: [3, 7, 15],
      }),
    ).toBe("reminder_before");

    expect(
      resolveDunningKindForReceivable({
        dueDateYmd: "2026-05-10",
        todayYmd: "2026-05-10",
        daysBefore: [3],
        daysAfter: [3, 7, 15],
      }),
    ).toBe("due_today");

    expect(
      resolveDunningKindForReceivable({
        dueDateYmd: "2026-05-10",
        todayYmd: "2026-05-17",
        daysBefore: [3],
        daysAfter: [3, 7, 15],
      }),
    ).toBe("overdue");

    // Dia fora da régua não dispara
    expect(
      resolveDunningKindForReceivable({
        dueDateYmd: "2026-05-10",
        todayYmd: "2026-05-12",
        daysBefore: [3],
        daysAfter: [3, 7, 15],
      }),
    ).toBeNull();
  });

  it("monta URL de WhatsApp com DDI 55 e mensagem com link público", () => {
    expect(normalizeBrazilianWhatsappPhone("(65) 99988-7766")).toBe("5565999887766");
    expect(normalizeBrazilianWhatsappPhone("+55 11 98888-1111")).toBe("5511988881111");

    const publicUrl = buildPublicInvoiceUrl("tok_abc123", "https://app.facila.com.br/");
    expect(publicUrl).toBe("https://app.facila.com.br/cobranca/tok_abc123");

    const msg = buildWhatsappBillingMessage({
      clientName: "Acme Ltda",
      companyName: "Facila Tecnologia",
      description: "Mensalidade 05/2026",
      netAmount: 938.5,
      dueDateYmd: "2026-05-10",
      publicUrl,
      pixCopyPaste: "000201PIX",
    });

    expect(msg).toContain("Acme Ltda");
    expect(msg).toContain("938,50");
    expect(msg).toContain("10/05/2026");
    expect(msg).toContain(publicUrl);

    const waUrl = buildWhatsappWebUrl("(65) 99988-7766", msg);
    expect(waUrl.startsWith("https://wa.me/5565999887766?text=")).toBe(true);
  });

  it("renderiza e-mail HTML escapado mostrando retenções fiscais e valor líquido", () => {
    const rendered = renderBillingEmailContent({
      kind: "invoice_package",
      clientName: 'Cliente <Teste> & "Cia"',
      companyName: "Facila",
      companyLegalName: "Facila ERP Ltda",
      companyDocument: "12.345.678/0001-99",
      description: "Consultoria TI",
      competenceLabel: "05/2026",
      grossAmount: 1000,
      netAmount: 938.5,
      withheldTotal: 61.5,
      dueDateYmd: "2026-05-10",
      nfseNumber: "202600001",
      pixCopyPaste: "000201BRGOV",
      publicUrl: "https://app.facila.com.br/cobranca/abc1234567890123",
      attachmentNames: ["DANFSe_202600001.pdf", "Boleto_001.pdf"],
    });

    expect(rendered.subject).toBe("Faturamento - NFS-e nº 202600001 - Facila ERP Ltda");
    expect(rendered.html).toContain("Cliente &lt;Teste&gt; &amp; &quot;Cia&quot;");
    expect(rendered.html).toContain("Retenções fiscais (NFS-e)");
    expect(rendered.html).toContain("938,50");
    expect(rendered.html).toContain("000201BRGOV");
    expect(rendered.html).toContain("#003366");
  });
});
