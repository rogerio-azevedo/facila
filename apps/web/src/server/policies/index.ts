import type { AppContext, CompanyContext } from "@/server/dal/context";

export type PolicyAction =
  | "platform:companies"
  | "platform:act-as"
  | "companies:manage"
  | "clients:manage"
  | "clients:read"
  | "contracts:manage"
  | "contracts:read"
  | "contract-readjustments:manage"
  | "contract-readjustments:read"
  | "accounts-receivable:manage"
  | "accounts-receivable:read"
  | "accounts-payable:manage"
  | "accounts-payable:read"
  | "billing-runs:manage"
  | "billing-runs:read"
  | "billing-communications:manage"
  | "billing-communications:read"
  | "issuers:manage"
  | "issuers:read"
  | "issuers:credentials"
  | "company-members:read"
  | "company-members:manage"
  | "company-invitations:manage"
  | "finance:read"
  | "finance:manage"
  | "finance:credentials"
  | "financial-categories:read"
  | "financial-categories:manage"
  | "cost-centers:read"
  | "cost-centers:manage"
  | "suppliers:read"
  | "suppliers:manage"
  | "bank-accounts:read"
  | "bank-accounts:manage"
  | "bank-reconciliation-rules:read"
  | "bank-reconciliation-rules:manage"
  | "bank-transactions:read"
  | "bank-transactions:manage"
  | "bank-webhook-events:read"
  | "company-finance-settings:read"
  | "company-finance-settings:manage"
  | "reports:read";

export function can(ctx: AppContext, action: PolicyAction): boolean {
  switch (action) {
    case "platform:companies":
      return ctx.kind === "platform" && ctx.role === "super_admin";

    case "platform:act-as":
      return ctx.kind === "platform" && ctx.role === "super_admin";

    case "company-members:read":
      return true;

    case "company-members:manage":
    case "company-invitations:manage":
      if (ctx.kind === "platform") {
        return ctx.role === "super_admin";
      }
      return ctx.role === "admin" || ctx.role === "super_admin";

    case "companies:manage":
    case "finance:credentials":
    case "issuers:credentials":
      if (ctx.kind === "platform") {
        return false;
      }
      return ctx.role === "admin" || ctx.role === "super_admin";

    case "clients:manage":
    case "clients:read":
    case "contracts:manage":
    case "contracts:read":
    case "contract-readjustments:manage":
    case "contract-readjustments:read":
    case "accounts-receivable:manage":
    case "accounts-receivable:read":
    case "accounts-payable:manage":
    case "accounts-payable:read":
    case "billing-runs:manage":
    case "billing-runs:read":
    case "billing-communications:manage":
    case "billing-communications:read":
    case "issuers:manage":
    case "issuers:read":
    case "finance:read":
    case "finance:manage":
    case "financial-categories:read":
    case "financial-categories:manage":
    case "cost-centers:read":
    case "cost-centers:manage":
    case "suppliers:read":
    case "suppliers:manage":
    case "bank-accounts:read":
    case "bank-accounts:manage":
    case "bank-reconciliation-rules:read":
    case "bank-reconciliation-rules:manage":
    case "bank-transactions:read":
    case "bank-transactions:manage":
    case "bank-webhook-events:read":
    case "company-finance-settings:read":
    case "company-finance-settings:manage":
    case "reports:read":
      return ctx.kind === "company";

    default:
      return false;
  }
}

export function isCompanyAdmin(ctx: CompanyContext) {
  return ctx.role === "admin" || ctx.role === "super_admin";
}
