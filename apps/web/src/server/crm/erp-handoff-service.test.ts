import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ auth: vi.fn() }));

const mocks = vi.hoisted(() => {
  const txMock = {
    insert: vi.fn(),
    select: vi.fn(),
  };

  return {
    txMock,
    transaction: vi.fn(async (fn: (tx: typeof txMock) => Promise<unknown>) => fn(txMock)),
    assertCrmEnabledForCompany: vi.fn(),
    getCrmOpportunityByIdInternal: vi.fn(),
    getCrmAccountByIdInternal: vi.fn(),
    getClientByIdInternal: vi.fn(),
    getCrmProposalByIdInternal: vi.fn(),
    listCrmProposalItemsInternal: vi.fn(),
    allocateNextServiceOrderNumber: vi.fn(),
    createCrmOpportunityLinkInternal: vi.fn(),
    appendCrmEventInternal: vi.fn(),
  };
});

vi.mock("@/server/db", () => ({
  db: {
    transaction: mocks.transaction,
  },
}));

vi.mock("@/server/crm/bootstrap", () => ({
  assertCrmEnabledForCompany: mocks.assertCrmEnabledForCompany,
}));

vi.mock("@/server/dal/crm-opportunities", () => ({
  getCrmOpportunityByIdInternal: mocks.getCrmOpportunityByIdInternal,
}));

vi.mock("@/server/dal/crm-accounts", () => ({
  getCrmAccountByIdInternal: mocks.getCrmAccountByIdInternal,
}));

vi.mock("@/server/dal/clients", () => ({
  getClientByIdInternal: mocks.getClientByIdInternal,
}));

vi.mock("@/server/dal/crm-proposals", () => ({
  getCrmProposalByIdInternal: mocks.getCrmProposalByIdInternal,
}));

vi.mock("@/server/dal/crm-proposal-items", () => ({
  listCrmProposalItemsInternal: mocks.listCrmProposalItemsInternal,
}));

vi.mock("@/server/dal/service-order-sequences", () => ({
  allocateNextServiceOrderNumber: mocks.allocateNextServiceOrderNumber,
}));

vi.mock("@/server/dal/crm-opportunity-links", () => ({
  createCrmOpportunityLinkInternal: mocks.createCrmOpportunityLinkInternal,
  listCrmOpportunityLinksByOpportunityId: vi.fn(),
}));

vi.mock("@/server/dal/crm-events", () => ({
  appendCrmEventInternal: mocks.appendCrmEventInternal,
}));

vi.mock("@/server/dal/sales-orders", () => ({
  allocateNextSalesOrderNumber: vi.fn(),
  createDraftSalesOrderInternal: vi.fn(),
}));

vi.mock("@/server/dal/sales-order-items", () => ({
  createSalesOrderItemsBatch: vi.fn(),
}));

vi.mock("@/server/dal/stock-locations", () => ({
  ensureDefaultStockLocationForCompany: vi.fn(),
}));

import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import {
  createDraftSalesOrderFromCrmService,
  createServiceOrderFromCrmService,
  linkErpDocumentToOpportunityService,
} from "@/server/crm/erp-handoff-service";

describe("CRM → ERP handoff services (authorization, scope, and atomic OS allocation)", () => {
  const companyId = "11111111-1111-4111-8111-111111111111";
  const oppId = "22222222-2222-4222-8222-222222222222";
  const accountId = "33333333-3333-4333-8333-333333333333";
  const clientId = "44444444-4444-4444-8444-444444444444";

  const salesOwner: CompanyContext = {
    kind: "company",
    userId: "user-sales-1",
    companyId,
    role: "sales",
    isActingAs: false,
  };

  const otherSales: CompanyContext = {
    kind: "company",
    userId: "user-sales-2",
    companyId,
    role: "sales",
    isActingAs: false,
  };

  const adminCtx: CompanyContext = {
    kind: "company",
    userId: "user-admin",
    companyId,
    role: "admin",
    isActingAs: false,
  };

  const memberCtx: CompanyContext = {
    kind: "company",
    userId: "user-member",
    companyId,
    role: "member",
    isActingAs: false,
  };

  const technicianCtx: CompanyContext = {
    kind: "company",
    userId: "user-tech",
    companyId,
    role: "technician",
    isActingAs: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mocks.assertCrmEnabledForCompany.mockResolvedValue({ settings: { enabled: true } });
    mocks.getCrmOpportunityByIdInternal.mockResolvedValue({
      id: oppId,
      companyId,
      accountId,
      ownerUserId: salesOwner.userId,
      title: "Instalação CFTV RF",
      status: "won",
    });
    mocks.getCrmAccountByIdInternal.mockResolvedValue({
      id: accountId,
      companyId,
      clientId,
      ownerUserId: salesOwner.userId,
    });
    mocks.getClientByIdInternal.mockResolvedValue({
      id: clientId,
      companyId,
      archivedAt: null,
    });
    mocks.allocateNextServiceOrderNumber.mockResolvedValue(42);
    mocks.createCrmOpportunityLinkInternal.mockResolvedValue({ id: "link-1" });
    mocks.appendCrmEventInternal.mockResolvedValue({ id: "evt-1" });

    let insertCall = 0;
    mocks.txMock.insert.mockImplementation(() => ({
      values: vi.fn().mockImplementation(() => {
        insertCall += 1;
        if (insertCall === 1) {
          return {
            returning: vi.fn().mockResolvedValue([{ id: "os-generated-1" }]),
          };
        }
        return Promise.resolve([]);
      }),
    }));
  });

  it("blocks technician via ForbiddenError on OS, draft sales order, and document link", async () => {
    await expect(
      createServiceOrderFromCrmService(technicianCtx, {
        opportunityId: oppId,
        title: "Instalação",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      createDraftSalesOrderFromCrmService(technicianCtx, {
        opportunityId: oppId,
        proposalId: "55555555-5555-4555-8555-555555555555",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    await expect(
      linkErpDocumentToOpportunityService(technicianCtx, {
        opportunityId: oppId,
        targetType: "service_order",
        targetId: "66666666-6666-4666-8666-666666666666",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("allows sales on own won opportunity and allocates OS number via DAL inside transaction", async () => {
    const res = await createServiceOrderFromCrmService(
      salesOwner,
      { opportunityId: oppId, title: "Instalação RF" },
      "Vendedor 1",
    );

    expect(res).toMatchObject({
      success: true,
      serviceOrderId: "os-generated-1",
      orderNumber: 42,
    });
    expect(mocks.allocateNextServiceOrderNumber).toHaveBeenCalledWith(companyId, mocks.txMock);
    expect(mocks.createCrmOpportunityLinkInternal).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        opportunityId: oppId,
        targetType: "service_order",
        targetId: "os-generated-1",
      }),
      mocks.txMock,
    );
  });

  it("denies sales opening OS or draft sales order on another seller's opportunity before allocating numbers", async () => {
    const osRes = await createServiceOrderFromCrmService(otherSales, {
      opportunityId: oppId,
      title: "Tentativa indevida",
    });

    expect(osRes).toMatchObject({ success: false, code: "forbidden" });
    expect(mocks.allocateNextServiceOrderNumber).not.toHaveBeenCalled();
    expect(mocks.txMock.insert).not.toHaveBeenCalled();

    const soRes = await createDraftSalesOrderFromCrmService(otherSales, {
      opportunityId: oppId,
      proposalId: "55555555-5555-4555-8555-555555555555",
    });
    expect(soRes).toMatchObject({ success: false, code: "forbidden" });
  });

  it("allows team-management roles (admin and member) to open OS on another seller's opportunity", async () => {
    for (const ctx of [adminCtx, memberCtx]) {
      vi.clearAllMocks();
      mocks.assertCrmEnabledForCompany.mockResolvedValue({ settings: { enabled: true } });
      mocks.getCrmOpportunityByIdInternal.mockResolvedValue({
        id: oppId,
        companyId,
        accountId,
        ownerUserId: salesOwner.userId,
        title: "Instalação CFTV RF",
        status: "won",
      });
      mocks.getCrmAccountByIdInternal.mockResolvedValue({
        id: accountId,
        companyId,
        clientId,
        ownerUserId: salesOwner.userId,
      });
      mocks.getClientByIdInternal.mockResolvedValue({
        id: clientId,
        companyId,
        archivedAt: null,
      });
      mocks.allocateNextServiceOrderNumber.mockResolvedValue(43);

      let call = 0;
      mocks.txMock.insert.mockImplementation(() => ({
        values: vi.fn().mockImplementation(() => {
          call += 1;
          return call === 1
            ? { returning: vi.fn().mockResolvedValue([{ id: `os-${ctx.role}` }]) }
            : Promise.resolve([]);
        }),
      }));

      const res = await createServiceOrderFromCrmService(ctx, {
        opportunityId: oppId,
        title: "Instalação equipe",
      });
      expect(res).toMatchObject({ success: true, orderNumber: 43 });
    }
  });

  it("rejects mismatched proposalId before allocating an OS number", async () => {
    mocks.getCrmProposalByIdInternal.mockResolvedValue({
      id: "55555555-5555-4555-8555-555555555555",
      opportunityId: "99999999-9999-4999-8999-999999999999",
    });

    const res = await createServiceOrderFromCrmService(salesOwner, {
      opportunityId: oppId,
      proposalId: "55555555-5555-4555-8555-555555555555",
      title: "Instalação com proposta de outra negociação",
    });

    expect(res).toMatchObject({ success: false, code: "invalid_state" });
    expect(mocks.allocateNextServiceOrderNumber).not.toHaveBeenCalled();
  });

  it("enforces targetType permission and opportunity scope in linkErpDocumentToOpportunityService", async () => {
    await expect(
      linkErpDocumentToOpportunityService(salesOwner, {
        opportunityId: oppId,
        targetType: "contract",
        targetId: "66666666-6666-4666-8666-666666666666",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    const otherSalesLink = await linkErpDocumentToOpportunityService(otherSales, {
      opportunityId: oppId,
      targetType: "service_order",
      targetId: "66666666-6666-4666-8666-666666666666",
    });
    expect(otherSalesLink).toMatchObject({ success: false, code: "forbidden" });
    expect(mocks.createCrmOpportunityLinkInternal).not.toHaveBeenCalled();
  });
});
