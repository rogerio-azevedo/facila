import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

class RedirectSentinel extends Error {
  constructor(public readonly url: string) {
    super(`NEXT_REDIRECT:${url}`);
  }
}

class ForbiddenSentinel extends Error {
  constructor() {
    super("NEXT_HTTP_ERROR_FALLBACK;403");
  }
}

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  getCurrentContext: vi.fn(),
  redirect: vi.fn((url: string): never => {
    throw new RedirectSentinel(url);
  }),
  forbidden: vi.fn((): never => {
    throw new ForbiddenSentinel();
  }),
  listAccountsReceivable: vi.fn(),
  listClientsByIds: vi.fn(),
  listContractIdsByNameSearch: vi.fn(),
  listContractSummariesByIds: vi.fn(),
  listBankAccountOptions: vi.fn(),
  listIssuerOptions: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  forbidden: mocks.forbidden,
}));

vi.mock("@/server/auth", () => ({
  auth: mocks.auth,
}));

vi.mock("@/server/dal/context", () => ({
  getCurrentContext: mocks.getCurrentContext,
}));

vi.mock("@/server/dal/accounts-receivable", () => ({
  listAccountsReceivable: mocks.listAccountsReceivable,
}));

vi.mock("@/server/dal/clients", () => ({
  listClientsByIds: mocks.listClientsByIds,
}));

vi.mock("@/server/dal/contracts", () => ({
  listContractIdsByNameSearch: mocks.listContractIdsByNameSearch,
  listContractSummariesByIds: mocks.listContractSummariesByIds,
}));

vi.mock("@/server/dal/bank-accounts", () => ({
  listBankAccountOptions: mocks.listBankAccountOptions,
}));

vi.mock("@/server/dal/issuers", () => ({
  listIssuerOptions: mocks.listIssuerOptions,
}));

vi.mock("@/components/accounts-receivable/accounts-receivable-list-panel", () => ({
  AccountsReceivableListPanel: () => null,
}));

import AccountsReceivablePage from "@/app/accounts-receivable/page";
import {
  requireCompanyPageAnyPermission,
  requireCompanyPagePermission,
  requirePlatformPagePermission,
} from "@/server/policies/page-guard";

describe("page-guard authorization helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mocks.getCurrentContext.mockResolvedValue(null);
    mocks.auth.mockResolvedValue(null);

    await expect(requireCompanyPagePermission("accounts-receivable:read")).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.forbidden).not.toHaveBeenCalled();
  });

  it("redirects suspended multi-company users to /select-company instead of /login", async () => {
    mocks.getCurrentContext.mockResolvedValue(null);
    mocks.auth.mockResolvedValue({
      user: {
        id: "user-1",
        suspendedCompanyId: "company-suspended-1",
        accessInvalidated: false,
      },
    });

    await expect(requireCompanyPagePermission("crm:read")).rejects.toThrow(
      "NEXT_REDIRECT:/select-company",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/select-company");
  });

  it("calls forbidden() when a sales user accesses a backoffice permission", async () => {
    mocks.getCurrentContext.mockResolvedValue({
      kind: "company",
      userId: "user-sales-1",
      companyId: "company-1",
      role: "sales",
      isActingAs: false,
    });

    await expect(requireCompanyPagePermission("accounts-receivable:read")).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;403",
    );
    expect(mocks.forbidden).toHaveBeenCalledTimes(1);
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("calls forbidden() when a technician accesses CRM", async () => {
    mocks.getCurrentContext.mockResolvedValue({
      kind: "company",
      userId: "user-tech-1",
      companyId: "company-1",
      role: "technician",
      isActingAs: false,
    });

    await expect(requireCompanyPagePermission("crm:read")).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;403",
    );
    expect(mocks.forbidden).toHaveBeenCalledTimes(1);
  });

  it("calls forbidden() when a platform super_admin (not acting-as) opens a company page", async () => {
    mocks.getCurrentContext.mockResolvedValue({
      kind: "platform",
      userId: "user-sa-1",
      role: "super_admin",
    });

    await expect(requireCompanyPagePermission("accounts-receivable:read")).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;403",
    );
  });

  it("allows company admin on accounts-receivable:read and sales on crm:read", async () => {
    const adminCtx = {
      kind: "company" as const,
      userId: "user-admin-1",
      companyId: "company-1",
      role: "admin" as const,
      isActingAs: false,
    };
    mocks.getCurrentContext.mockResolvedValue(adminCtx);
    await expect(requireCompanyPagePermission("accounts-receivable:read")).resolves.toEqual(
      adminCtx,
    );

    const salesCtx = {
      kind: "company" as const,
      userId: "user-sales-1",
      companyId: "company-1",
      role: "sales" as const,
      isActingAs: false,
    };
    mocks.getCurrentContext.mockResolvedValue(salesCtx);
    await expect(requireCompanyPageAnyPermission(["crm:read", "crm:manage-team"])).resolves.toEqual(
      salesCtx,
    );
  });

  it("protects platform pages against company admins and allows platform super_admin", async () => {
    mocks.getCurrentContext.mockResolvedValue({
      kind: "company",
      userId: "user-admin-1",
      companyId: "company-1",
      role: "admin",
      isActingAs: false,
    });
    await expect(requirePlatformPagePermission("platform:companies")).rejects.toThrow(
      "NEXT_HTTP_ERROR_FALLBACK;403",
    );

    const platformCtx = {
      kind: "platform" as const,
      userId: "user-sa-1",
      role: "super_admin" as const,
    };
    mocks.getCurrentContext.mockResolvedValue(platformCtx);
    await expect(requirePlatformPagePermission("platform:companies")).resolves.toEqual(platformCtx);
  });

  it("blocks sales on /accounts-receivable via forbidden() BEFORE invoking any DAL query", async () => {
    mocks.getCurrentContext.mockResolvedValue({
      kind: "company",
      userId: "user-sales-1",
      companyId: "company-1",
      role: "sales",
      isActingAs: false,
    });

    await expect(
      AccountsReceivablePage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;403");

    expect(mocks.forbidden).toHaveBeenCalledTimes(1);
    expect(mocks.listAccountsReceivable).not.toHaveBeenCalled();
    expect(mocks.listClientsByIds).not.toHaveBeenCalled();
    expect(mocks.listContractIdsByNameSearch).not.toHaveBeenCalled();
    expect(mocks.listContractSummariesByIds).not.toHaveBeenCalled();
    expect(mocks.listBankAccountOptions).not.toHaveBeenCalled();
    expect(mocks.listIssuerOptions).not.toHaveBeenCalled();
  });
});
