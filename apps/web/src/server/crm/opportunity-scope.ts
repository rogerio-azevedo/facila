import "server-only";

import type { CompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

/**
 * Regra única de escopo de carteira no CRM, compartilhada entre leituras (`getCrmOpportunityById`),
 * fechamento (`winOpportunityService`) e ações de passagem CRM → ERP (OS, Pedido, Contrato).
 *
 * - Perfis com `crm:manage-team` (admin, super_admin em act-as, member) operam toda a carteira da empresa.
 * - Vendedores (`sales`) operam apenas negociações/fichas próprias ou sem responsável atribuído.
 */
export function canActorAccessCrmOwner(
  ctx: CompanyContext,
  ownerUserId: string | null | undefined,
): boolean {
  if (can(ctx, "crm:manage-team")) {
    return true;
  }
  if (!can(ctx, "crm:read")) {
    return false;
  }
  return !ownerUserId || ownerUserId === ctx.userId;
}
