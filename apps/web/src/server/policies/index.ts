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
  | "company-members:directory"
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
  | "reports:read"
  // Fase 1 — Catálogo, Estoque, Ativos/Comodato e Pedidos de Venda
  | "products:read"
  | "products:manage"
  | "service-catalog:read"
  | "service-catalog:manage"
  | "stock-locations:read"
  | "stock-locations:manage"
  | "stock-movements:read"
  | "stock-movements:manage"
  | "asset-units:read"
  | "asset-units:manage"
  | "sales-orders:read"
  | "sales-orders:manage"
  // Fase 2+ — Ordens de Serviço
  | "service-orders:read"
  | "service-orders:manage"
  | "service-orders:field"
  // Fase 3 — IA por Voz & Sessões Mobile
  | "ai-settings:manage"
  | "ai-voice:use"
  // Fase 5 — NF-e (Modelo 55 / Produtos)
  | "product-invoices:read"
  | "product-invoices:manage"
  // Fase 6 — CRM & Esteira Comercial (Lead até Faturamento)
  | "crm:read"
  | "crm:manage-own"
  | "crm:manage-team"
  | "crm:win-opportunity"
  | "crm:proposals:manage"
  | "crm:handoff:service-order"
  | "crm:handoff:sales-order"
  | "crm:analytics:read"
  | "crm:settings:manage"
  | "crm:refer-lead"
  // Fase 7 — Gestão de Contratos (CLM), Modelos Inteligentes & Assinatura Digital
  | "contract-templates:read"
  | "contract-templates:manage"
  | "contract-documents:read"
  | "contract-documents:manage"
  | "contract-documents:follow-up"
  | "contract-settings:manage";

export function isCompanyAdmin(ctx: CompanyContext) {
  return ctx.role === "admin" || ctx.role === "super_admin";
}

export function isCompanyBackoffice(ctx: AppContext): ctx is CompanyContext {
  return ctx.kind === "company" && ctx.role !== "technician" && ctx.role !== "sales";
}

export function isCompanyCommercial(ctx: AppContext): ctx is CompanyContext {
  return ctx.kind === "company" && ctx.role !== "technician";
}

export function can(ctx: AppContext, action: PolicyAction): boolean {
  switch (action) {
    case "platform:companies":
    case "platform:act-as":
      return ctx.kind === "platform" && ctx.role === "super_admin";

    case "company-members:directory":
      // Diretório leve (nome + papel de membros ativos) para seletores internos de CRM/OS
      return isCompanyCommercial(ctx);

    case "company-members:read":
      // Tela /users (leitura mínima para Membro legado; bloqueada para Vendedor e Técnico)
      return ctx.kind === "platform"
        ? ctx.role === "super_admin"
        : isCompanyBackoffice(ctx);

    case "company-members:manage":
    case "company-invitations:manage":
      if (ctx.kind === "platform") {
        return ctx.role === "super_admin";
      }
      return ctx.role === "admin" || ctx.role === "super_admin";

    case "companies:manage":
    case "finance:credentials":
    case "issuers:credentials":
    case "ai-settings:manage":
    case "crm:settings:manage":
    case "contract-settings:manage":
      if (ctx.kind === "platform") {
        return false;
      }
      return ctx.role === "admin" || ctx.role === "super_admin";

    // Operações acessíveis a todos os papéis da empresa (incluindo técnico de campo e vendedor)
    case "products:read":
    case "service-catalog:read":
    case "stock-locations:read":
    case "asset-units:read":
    case "service-orders:field":
    case "ai-voice:use":
    case "crm:refer-lead":
      return ctx.kind === "company";

    // Operações comerciais (admin, super_admin, member, sales) — BLOQUEADAS para technician
    case "crm:read":
    case "crm:manage-own":
    case "crm:win-opportunity":
    case "crm:proposals:manage":
    case "crm:handoff:service-order":
    case "crm:handoff:sales-order":
    case "crm:analytics:read":
    case "clients:read":
    case "contract-documents:follow-up":
      return isCompanyCommercial(ctx);

    // Gestão de equipe CRM / revisão cadastral (admin, super_admin, member)
    case "crm:manage-team":
      return isCompanyBackoffice(ctx);

    // Todo backoffice (financeiro, fiscal, estoque geral, pedidos, despacho OS, contratos)
    // Explicitamente BLOQUEADO para "technician" e "sales"
    case "clients:manage":
    case "contracts:manage":
    case "contracts:read":
    case "contract-readjustments:manage":
    case "contract-readjustments:read":
    case "contract-templates:read":
    case "contract-templates:manage":
    case "contract-documents:read":
    case "contract-documents:manage":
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
    case "products:manage":
    case "service-catalog:manage":
    case "stock-locations:manage":
    case "stock-movements:read":
    case "stock-movements:manage":
    case "asset-units:manage":
    case "sales-orders:read":
    case "sales-orders:manage":
    case "service-orders:read":
    case "service-orders:manage":
    case "product-invoices:read":
    case "product-invoices:manage":
      return isCompanyBackoffice(ctx);

    default:
      return false;
  }
}
