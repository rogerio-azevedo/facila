import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

const mocks = vi.hoisted(() => {
  const txMock = {};
  return {
    txMock,
    transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    findCompany: vi.fn(),
    assertCrmEnabledForCompany: vi.fn(),
    getMailTransportStatus: vi.fn(),
    sendTransactionalEmail: vi.fn(),
    renderProposalPdfBuffer: vi.fn(),
    getCrmProposalByIdInternal: vi.fn(),
    getCrmOpportunityByIdInternal: vi.fn(),
    getCrmAccountByIdInternal: vi.fn(),
    listCrmProposalItemsInternal: vi.fn(),
    insertCrmProposalCommunicationInternal: vi.fn(),
    updateCrmProposalInternal: vi.fn(),
    supersedePreviousProposalsInternal: vi.fn(),
    appendCrmEventInternal: vi.fn(),
    createCrmActivityInternal: vi.fn(),
    listCrmPipelineStagesInternal: vi.fn(),
    updateCrmOpportunityVersionedInternal: vi.fn(),
  };
});

vi.mock("@/server/db", () => ({
  db: {
    transaction: mocks.transaction,
    query: {
      companies: {
        findFirst: mocks.findCompany,
      },
    },
  },
}));

vi.mock("@/server/crm/bootstrap", () => ({
  assertCrmEnabledForCompany: mocks.assertCrmEnabledForCompany,
}));

vi.mock("@/server/email/smtp-sender", () => ({
  getMailTransportStatus: mocks.getMailTransportStatus,
  sendTransactionalEmail: mocks.sendTransactionalEmail,
}));

vi.mock("@/server/crm/proposal-pdf", () => ({
  renderProposalPdfBuffer: mocks.renderProposalPdfBuffer,
}));

vi.mock("@/server/dal/crm-proposals", () => ({
  getCrmProposalByIdInternal: mocks.getCrmProposalByIdInternal,
  updateCrmProposalInternal: mocks.updateCrmProposalInternal,
  supersedePreviousProposalsInternal: mocks.supersedePreviousProposalsInternal,
}));

vi.mock("@/server/dal/crm-opportunities", () => ({
  getCrmOpportunityByIdInternal: mocks.getCrmOpportunityByIdInternal,
  updateCrmOpportunityVersionedInternal: mocks.updateCrmOpportunityVersionedInternal,
}));

vi.mock("@/server/dal/crm-accounts", () => ({
  getCrmAccountByIdInternal: mocks.getCrmAccountByIdInternal,
}));

vi.mock("@/server/dal/crm-proposal-items", () => ({
  listCrmProposalItemsInternal: mocks.listCrmProposalItemsInternal,
}));

vi.mock("@/server/dal/crm-proposal-communications", () => ({
  insertCrmProposalCommunicationInternal: mocks.insertCrmProposalCommunicationInternal,
}));

vi.mock("@/server/dal/crm-events", () => ({
  appendCrmEventInternal: mocks.appendCrmEventInternal,
}));

vi.mock("@/server/dal/crm-activities", () => ({
  createCrmActivityInternal: mocks.createCrmActivityInternal,
}));

vi.mock("@/server/dal/crm-pipeline-stages", () => ({
  listCrmPipelineStagesInternal: mocks.listCrmPipelineStagesInternal,
}));

vi.mock("@/server/dal/users", () => ({
  getUserById: vi.fn(),
}));

import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { sendProposalEmailService } from "@/server/crm/proposal-email-service";

describe("sendProposalEmailService", () => {
  const companyId = "11111111-1111-4111-8111-111111111111";
  const proposalId = "22222222-2222-4222-8222-222222222222";
  const oppId = "33333333-3333-4333-8333-333333333333";
  const accountId = "44444444-4444-4444-8444-444444444444";

  const salesCtx: CompanyContext = {
    kind: "company",
    userId: "seller-1",
    companyId,
    role: "sales",
    isActingAs: false,
  };

  const techCtx: CompanyContext = {
    kind: "company",
    userId: "tech-1",
    companyId,
    role: "technician",
    isActingAs: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertCrmEnabledForCompany.mockResolvedValue({
      settings: { enabled: true, autoMoveStageOnProposalSent: true },
    });
    mocks.getMailTransportStatus.mockReturnValue({ configured: true, provider: "smtp" });
    mocks.sendTransactionalEmail.mockResolvedValue({ provider: "smtp", messageId: "msg-123" });
    mocks.renderProposalPdfBuffer.mockResolvedValue(Buffer.from("%PDF-1.4"));
    mocks.findCompany.mockResolvedValue({
      name: "Facila Segurança",
      legalName: "Facila Ltda",
      document: "11222333000181",
      email: "comercial@facila.com.br",
      phone: "(11) 3333-4444",
      logoUrl: null,
    });
    mocks.getCrmProposalByIdInternal.mockResolvedValue({
      id: proposalId,
      companyId,
      opportunityId: oppId,
      code: "PROP-0001-v1",
      title: "Orçamento CFTV",
      status: "draft",
      publicToken: "tok".repeat(16),
      validUntil: new Date("2026-12-30T00:00:00Z"),
      totalOneTimeAmount: "3500.00",
      totalMrrAmount: "250.00",
      paymentMethod: "boleto",
      installmentsCount: 3,
      sentAt: null,
    });
    mocks.getCrmOpportunityByIdInternal.mockResolvedValue({
      id: oppId,
      companyId,
      accountId,
      pipelineId: "pipe-1",
      stageId: "stage-visit",
      ownerUserId: "seller-1",
      title: "Instalação Loja Centro",
      status: "open",
      version: 2,
    });
    mocks.getCrmAccountByIdInternal.mockResolvedValue({
      id: accountId,
      name: "Loja Centro Ltda",
      tradeName: "Loja Centro",
    });
    mocks.listCrmProposalItemsInternal.mockResolvedValue([]);
    mocks.listCrmPipelineStagesInternal.mockResolvedValue([
      { id: "stage-visit", name: "Visita / Levantamento", kind: "open", position: 3 },
      { id: "stage-prop", name: "Proposta / Orçamento", kind: "open", position: 4 },
    ]);
    mocks.updateCrmOpportunityVersionedInternal.mockResolvedValue({ id: oppId, version: 3 });
  });

  it("blocks technician role with ForbiddenError", async () => {
    await expect(
      sendProposalEmailService(techCtx, {
        proposalId,
        recipients: ["cliente@example.com"],
        subject: "Proposta",
        message: "Segue proposta",
        includePdfAttachment: false,
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("sends HTML email, records communication, marks draft as sent, schedules follow-up, and advances stage", async () => {
    const res = await sendProposalEmailService(
      salesCtx,
      {
        proposalId,
        recipients: ["compras@lojacentro.com.br"],
        subject: "Proposta PROP-0001-v1 — Facila Segurança",
        message: "Olá, segue nosso orçamento interativo.",
        includePdfAttachment: true,
        scheduleFollowUpDays: 2,
      },
      { name: "Ana Consultora", email: "ana@facila.com.br" },
    );

    expect(res).toMatchObject({
      success: true,
      provider: "smtp",
      recipients: ["compras@lojacentro.com.br"],
      stageAutoMoved: true,
    });
    expect(mocks.renderProposalPdfBuffer).toHaveBeenCalledTimes(1);
    expect(mocks.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["compras@lojacentro.com.br"],
        replyTo: "ana@facila.com.br",
        attachments: [expect.objectContaining({ filename: "PROP-0001-v1.pdf" })],
      }),
    );
    expect(mocks.insertCrmProposalCommunicationInternal).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        proposalId,
        channel: "email",
        status: "sent",
        includePdfAttachment: true,
      }),
      mocks.txMock,
    );
    expect(mocks.updateCrmProposalInternal).toHaveBeenCalledWith(
      companyId,
      proposalId,
      expect.objectContaining({ status: "sent" }),
      mocks.txMock,
    );
    expect(mocks.createCrmActivityInternal).toHaveBeenCalledTimes(1);
    expect(mocks.updateCrmOpportunityVersionedInternal).toHaveBeenCalledWith(
      companyId,
      oppId,
      2,
      expect.objectContaining({ stageId: "stage-prop" }),
      mocks.txMock,
    );
  });

  it("records failed communication and returns friendly error when SMTP rejects", async () => {
    mocks.sendTransactionalEmail.mockRejectedValue(new Error("SMTP auth failed"));

    const res = await sendProposalEmailService(salesCtx, {
      proposalId,
      recipients: ["compras@lojacentro.com.br"],
      subject: "Proposta",
      message: "Segue orçamento.",
      includePdfAttachment: false,
    });

    expect(res).toMatchObject({
      success: false,
      error: expect.stringContaining("SMTP auth failed"),
    });
    expect(mocks.insertCrmProposalCommunicationInternal).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        proposalId,
        channel: "email",
        status: "failed",
        errorMessage: "SMTP auth failed",
      }),
    );
    expect(mocks.updateCrmProposalInternal).not.toHaveBeenCalled();
  });
});
