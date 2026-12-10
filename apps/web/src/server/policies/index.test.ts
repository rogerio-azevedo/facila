import { describe, expect, it } from "vitest";

import type { AppContext } from "@/server/dal/context";
import { can, type PolicyAction } from "@/server/policies";

describe("policies RBAC matrix", () => {
  const adminCtx: AppContext = {
    kind: "company",
    userId: "user-admin",
    companyId: "company-1",
    role: "admin",
    isActingAs: false,
  };

  const superAdminCompanyCtx: AppContext = {
    kind: "company",
    userId: "user-sa",
    companyId: "company-1",
    role: "super_admin",
    isActingAs: true,
  };

  const memberCtx: AppContext = {
    kind: "company",
    userId: "user-member",
    companyId: "company-1",
    role: "member",
    isActingAs: false,
  };

  const salesCtx: AppContext = {
    kind: "company",
    userId: "user-sales",
    companyId: "company-1",
    role: "sales",
    isActingAs: false,
  };

  const technicianCtx: AppContext = {
    kind: "company",
    userId: "user-tech",
    companyId: "company-1",
    role: "technician",
    isActingAs: false,
  };

  const platformCtx: AppContext = {
    kind: "platform",
    userId: "user-sa",
    role: "super_admin",
  };

  it("allows only company admin and super_admin to access issuer credentials", () => {
    expect(can(adminCtx, "issuers:credentials")).toBe(true);
    expect(can(superAdminCompanyCtx, "issuers:credentials")).toBe(true);
    expect(can(memberCtx, "issuers:credentials")).toBe(false);
    expect(can(salesCtx, "issuers:credentials")).toBe(false);
    expect(can(technicianCtx, "issuers:credentials")).toBe(false);
    expect(can(platformCtx, "issuers:credentials")).toBe(false);
  });

  it("allows company members to read issuer metadata and manage ERP modules", () => {
    expect(can(memberCtx, "issuers:read")).toBe(true);
    expect(can(memberCtx, "products:manage")).toBe(true);
    expect(can(memberCtx, "stock-movements:manage")).toBe(true);
    expect(can(memberCtx, "sales-orders:manage")).toBe(true);
    expect(can(memberCtx, "service-orders:manage")).toBe(true);
  });

  it("strictly blocks technician from all financial, fiscal, CRM, billing, and admin actions", () => {
    const blockedForTechnician: PolicyAction[] = [
      "companies:manage",
      "company-members:directory",
      "company-members:read",
      "company-members:manage",
      "company-invitations:manage",
      "clients:read",
      "clients:manage",
      "contracts:read",
      "contracts:manage",
      "accounts-receivable:read",
      "accounts-receivable:manage",
      "accounts-payable:read",
      "accounts-payable:manage",
      "billing-runs:read",
      "billing-runs:manage",
      "issuers:read",
      "issuers:manage",
      "issuers:credentials",
      "finance:read",
      "finance:manage",
      "finance:credentials",
      "bank-accounts:read",
      "bank-accounts:manage",
      "bank-transactions:read",
      "reports:read",
      "suppliers:read",
      "products:manage",
      "service-catalog:manage",
      "stock-locations:manage",
      "stock-movements:read",
      "stock-movements:manage",
      "asset-units:manage",
      "sales-orders:read",
      "sales-orders:manage",
      "service-orders:manage",
      "ai-settings:manage",
      "product-invoices:read",
      "product-invoices:manage",
      "crm:read",
      "crm:manage-own",
      "crm:manage-team",
      "crm:win-opportunity",
      "crm:proposals:manage",
      "crm:analytics:read",
      "crm:settings:manage",
    ];

    for (const action of blockedForTechnician) {
      expect(can(technicianCtx, action), `technician must be denied ${action}`).toBe(false);
    }
  });

  it("grants technician only field-scoped actions and lead referral", () => {
    const allowedForTechnician: PolicyAction[] = [
      "service-orders:field",
      "products:read",
      "service-catalog:read",
      "stock-locations:read",
      "asset-units:read",
      "ai-voice:use",
      "crm:refer-lead",
    ];

    for (const action of allowedForTechnician) {
      expect(can(technicianCtx, action), `technician must be allowed ${action}`).toBe(true);
    }
  });

  it("grants sales commercial/CRM actions while isolating financial, fiscal, and admin actions", () => {
    const allowedForSales: PolicyAction[] = [
      "crm:read",
      "crm:manage-own",
      "crm:win-opportunity",
      "crm:proposals:manage",
      "crm:handoff:service-order",
      "crm:handoff:sales-order",
      "crm:analytics:read",
      "crm:refer-lead",
      "clients:read",
      "products:read",
      "service-catalog:read",
      "company-members:directory",
      "ai-voice:use",
    ];

    for (const action of allowedForSales) {
      expect(can(salesCtx, action), `sales must be allowed ${action}`).toBe(true);
    }

    const blockedForSales: PolicyAction[] = [
      "crm:manage-team",
      "crm:settings:manage",
      "clients:manage",
      "companies:manage",
      "company-members:read",
      "company-members:manage",
      "company-invitations:manage",
      "accounts-payable:read",
      "accounts-payable:manage",
      "accounts-receivable:read",
      "accounts-receivable:manage",
      "billing-runs:read",
      "billing-runs:manage",
      "bank-accounts:read",
      "bank-transactions:read",
      "finance:read",
      "finance:manage",
      "finance:credentials",
      "issuers:read",
      "issuers:manage",
      "issuers:credentials",
      "reports:read",
      "suppliers:read",
      "product-invoices:read",
      "product-invoices:manage",
      "ai-settings:manage",
    ];

    for (const action of blockedForSales) {
      expect(can(salesCtx, action), `sales must be denied ${action}`).toBe(false);
    }
  });
});
