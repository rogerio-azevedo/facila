import { describe, expect, it } from "vitest";

import {
  buildPublicProposalUrl,
  renderProposalCustomerEmail,
  renderProposalOwnerNotificationEmail,
} from "@/lib/crm-proposal-email";

describe("CRM proposal email rendering", () => {
  it("builds public proposal URLs cleanly without trailing slashes", () => {
    expect(buildPublicProposalUrl("abc123token", "https://app.facila.com.br/")).toBe(
      "https://app.facila.com.br/proposta/abc123token",
    );
  });

  it("renders customer email escaping HTML and embedding interactive CTA link and totals", () => {
    const rendered = renderProposalCustomerEmail({
      companyName: "Facila <Segurança>",
      companyLegalName: "Facila Ltda",
      companyPhone: "(11) 3333-4444",
      companyEmail: "comercial@facila.com.br",
      companyLogoUrl: "https://cdn.example.com/logo.png",
      customerName: "Cliente Teste",
      sellerName: "Ana Vendedora",
      proposalCode: "PROP-0010-v2",
      proposalTitle: "CFTV & Alarme",
      validUntil: new Date("2026-12-30T00:00:00Z"),
      totalOneTimeAmount: 4500,
      totalMrrAmount: 350,
      paymentMethod: "boleto",
      installmentsCount: 3,
      subject: "Proposta PROP-0010-v2",
      message: "Olá <script>alert(1)</script>\nSegue o orçamento.",
      publicUrl: "https://app.facila.com.br/proposta/tok999",
      includePdfAttachment: true,
    });

    expect(rendered.subject).toBe("Proposta PROP-0010-v2");
    expect(rendered.html).toContain("https://app.facila.com.br/proposta/tok999");
    expect(rendered.html).toContain("Visualizar e Aprovar Proposta / Orçamento");
    expect(rendered.html).not.toContain("<script>");
    expect(rendered.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(rendered.html).toContain("também anexada neste e-mail");
    expect(rendered.text).toContain("https://app.facila.com.br/proposta/tok999");
  });

  it("renders owner notification emails for viewed, accepted, and rejected events", () => {
    const accepted = renderProposalOwnerNotificationEmail({
      eventKind: "accepted",
      companyName: "Facila",
      customerName: "Padaria Central",
      proposalCode: "PROP-0005-v1",
      proposalTitle: "Automação PDV",
      opportunityUrl: "https://app.facila.com.br/crm/opportunities/opp-1",
      proposalUrl: "https://app.facila.com.br/crm/proposals/prop-1",
      acceptedByName: "João Sócio",
      acceptedByDocument: "11222333000181",
      totalOneTimeAmount: 8900,
      totalMrrAmount: 490,
    });

    expect(accepted.subject).toContain("APROVADA");
    expect(accepted.html).toContain("João Sócio");
    expect(accepted.html).toContain("11222333000181");
    expect(accepted.html).toContain("/crm/opportunities/opp-1");

    const rejected = renderProposalOwnerNotificationEmail({
      eventKind: "rejected",
      companyName: "Facila",
      customerName: "Padaria Central",
      proposalCode: "PROP-0005-v1",
      proposalTitle: "Automação PDV",
      opportunityUrl: "https://app.facila.com.br/crm/opportunities/opp-1",
      proposalUrl: "https://app.facila.com.br/crm/proposals/prop-1",
      rejectionReason: "Fazer em 6 parcelas",
      totalOneTimeAmount: 8900,
      totalMrrAmount: 0,
    });

    expect(rejected.subject).toContain("ajuste");
    expect(rejected.html).toContain("Fazer em 6 parcelas");
  });
});
