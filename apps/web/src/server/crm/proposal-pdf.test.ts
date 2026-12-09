import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { renderProposalPdfBuffer } from "@/server/crm/proposal-pdf";

describe("renderProposalPdfBuffer", () => {
  it("generates a valid PDF binary with one-time and recurring proposal items", async () => {
    const buffer = await renderProposalPdfBuffer({
      isExpired: false,
      opportunityTitle: "Sistema de Controle de Acesso",
      company: {
        name: "Facila Segurança",
        legalName: "Facila Segurança Ltda",
        document: "11222333000181",
        email: "comercial@facila.com.br",
        phone: "(11) 3333-4444",
        logoUrl: null,
      },
      customer: {
        name: "Condomínio Primavera",
        tradeName: "Condomínio Primavera",
      },
      proposal: {
        id: "prop-1",
        companyId: "comp-1",
        opportunityId: "opp-1",
        proposalNumber: 1,
        versionNumber: 1,
        code: "PROP-0001-v1",
        title: "Proposta Comercial — Controle de Acesso",
        status: "accepted",
        publicToken: "a".repeat(48),
        validUntil: new Date("2026-12-30T00:00:00Z"),
        oneTimeSubtotal: "4500.00",
        mrrSubtotal: "690.00",
        discountAmount: "200.00",
        totalOneTimeAmount: "4300.00",
        totalMrrAmount: "690.00",
        paymentMethod: "boleto",
        installmentsCount: 3,
        paymentTerms: "Entrada + 2 parcelas no boleto.",
        notes: "Instalação em até 5 dias úteis.",
        sentAt: new Date("2026-12-09T12:00:00Z"),
        firstViewedAt: new Date("2026-12-09T12:15:00Z"),
        lastViewedAt: new Date("2026-12-09T12:15:00Z"),
        viewCount: 1,
        acceptedAt: new Date("2026-12-09T12:30:00Z"),
        acceptedByName: "Roberto Síndico",
        acceptedByDocument: null,
        acceptedByIp: "127.0.0.1",
        rejectedAt: null,
        rejectionReason: null,
        createdByUserId: "user-1",
        createdAt: new Date("2026-12-09T11:50:00Z"),
        updatedAt: new Date("2026-12-09T12:30:00Z"),
      },
      items: [
        {
          id: "item-1",
          companyId: "comp-1",
          proposalId: "prop-1",
          lineNumber: 1,
          itemKind: "product",
          billingKind: "one_time",
          productId: null,
          serviceCatalogId: null,
          skuOrCode: "CTRL-01",
          description: "Controladora Facial IP",
          unit: "UN",
          quantity: "2.0000",
          unitPrice: "2250.0000",
          discount: "0.00",
          totalPrice: "4500.00",
          billingCycle: null,
          createdAt: new Date(),
        },
        {
          id: "item-2",
          companyId: "comp-1",
          proposalId: "prop-1",
          lineNumber: 2,
          itemKind: "service",
          billingKind: "recurring",
          productId: null,
          serviceCatalogId: null,
          skuOrCode: "MAN-MENSAL",
          description: "Manutenção Preventiva Mensal",
          unit: "VISITA",
          quantity: "1.0000",
          unitPrice: "690.0000",
          discount: "0.00",
          totalPrice: "690.00",
          billingCycle: "monthly",
          createdAt: new Date(),
        },
      ],
    });

    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(buffer.subarray(0, 5).toString("utf8")).toBe("%PDF-");
  });
});
