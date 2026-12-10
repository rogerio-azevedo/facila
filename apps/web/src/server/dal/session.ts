import "server-only";

import type { CompanyRole } from "@facila/shared";

import {
  getMembership,
  listActiveMembershipsByUserId,
} from "@/server/dal/company-members";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";

type DbUser = typeof users.$inferSelect;

type SessionCompanyOptions = {
  activeCompanyId?: string | null;
  isActingAs?: boolean;
};

export type ResolvedSessionCompanyContext = {
  activeCompanyId: string | null;
  companyRole: CompanyRole | null;
  isActingAs: boolean;
  suspendedCompanyId: string | null;
};

/**
 * Resolve o contexto de empresa da sessão estritamente a partir do banco de dados:
 * - Considera somente vínculos `status = 'active'`.
 * - Se a empresa atualmente ativa na sessão (`options.activeCompanyId`) foi suspensa ou removida,
 *   retorna `activeCompanyId: null` e `suspendedCompanyId` explícito para que a UI mostre o aviso
 *   de suspensão e permita ao usuário escolher outra empresa ativa (sem alternar silenciosamente).
 * - Caso não haja empresa ativa no token (ex.: login novo ou aceite de convite), prioriza
 *   `user.lastActiveCompanyId` (definido no aceite do convite e na troca de empresa) antes do fallback.
 */
export async function resolveSessionCompanyContext(
  user: DbUser,
  options: SessionCompanyOptions = {},
): Promise<ResolvedSessionCompanyContext> {
  if (user.platformRole === "super_admin") {
    if (options.activeCompanyId && options.isActingAs) {
      const company = await db.query.companies.findFirst({
        where: (companies, { eq: eqFn }) => eqFn(companies.id, options.activeCompanyId!),
      });

      if (company) {
        return {
          activeCompanyId: company.id,
          companyRole: null,
          isActingAs: true,
          suspendedCompanyId: null,
        };
      }
    }

    return {
      activeCompanyId: null,
      companyRole: null,
      isActingAs: false,
      suspendedCompanyId: null,
    };
  }

  const activeMemberships = await listActiveMembershipsByUserId(user.id);

  // Se o token já estava operando em uma empresa específica e esse vínculo deixou de estar ativo,
  // sinaliza explicitamente `suspendedCompanyId` em vez de saltar silenciosamente para outra empresa.
  if (options.activeCompanyId) {
    const activeMatch = activeMemberships.find(
      (membership) => membership.companyId === options.activeCompanyId,
    );
    if (activeMatch) {
      return {
        activeCompanyId: activeMatch.companyId,
        companyRole: activeMatch.role,
        isActingAs: false,
        suspendedCompanyId: null,
      };
    }

    const existingMembership = await getMembership(user.id, options.activeCompanyId);
    return {
      activeCompanyId: null,
      companyRole: null,
      isActingAs: false,
      suspendedCompanyId:
        existingMembership?.status === "suspended"
          ? existingMembership.companyId
          : options.activeCompanyId,
    };
  }

  if (activeMemberships.length === 0) {
    return {
      activeCompanyId: null,
      companyRole: null,
      isActingAs: false,
      suspendedCompanyId: user.lastActiveCompanyId ?? null,
    };
  }

  // Prioriza a última empresa ativa/aceita em convite
  const preferred = user.lastActiveCompanyId
    ? activeMemberships.find((membership) => membership.companyId === user.lastActiveCompanyId)
    : undefined;

  const active = preferred ?? activeMemberships[0]!;

  return {
    activeCompanyId: active.companyId,
    companyRole: active.role,
    isActingAs: false,
    suspendedCompanyId: null,
  };
}

export { getActiveMembership, getMembership } from "@/server/dal/company-members";
