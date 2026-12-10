import "server-only";

import type { CompanyRole, MobileCompanyOption } from "@facila/shared";

import { getCompanyById } from "@/server/dal/companies";
import { getMembership, listActiveMembershipsByUserId } from "@/server/dal/company-members";
import { findActiveMobileSessionById } from "@/server/dal/mobile-sessions";
import { verifyMobileAccessToken } from "@/server/mobile/jwt";

export class MobileAuthError extends Error {
  status: number;

  constructor(message = "Sessão expirada ou inválida.", status = 401) {
    super(message);
    this.name = "MobileAuthError";
    this.status = status;
  }
}

export type AuthenticatedMobileContext = {
  userId: string;
  companyId: string;
  role: CompanyRole;
  sessionId: string;
};

export async function authenticateMobileRequest(
  request: Request,
): Promise<AuthenticatedMobileContext> {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) {
    throw new MobileAuthError("Token de autenticação ausente.", 401);
  }

  const token = header.slice(7).trim();
  const payload = verifyMobileAccessToken(token);
  if (!payload) {
    throw new MobileAuthError("Token inválido ou expirado.", 401);
  }

  const [session, membership] = await Promise.all([
    findActiveMobileSessionById(payload.sid),
    getMembership(payload.sub, payload.cid),
  ]);

  if (!session || session.userId !== payload.sub || session.companyId !== payload.cid) {
    throw new MobileAuthError("Sessão mobile revogada ou expirada.", 401);
  }

  if (!membership) {
    throw new MobileAuthError("Usuário não pertence mais a esta empresa.", 403);
  }

  if (membership.status !== "active") {
    throw new MobileAuthError("Seu acesso a esta empresa está suspenso.", 403);
  }

  return {
    userId: payload.sub,
    companyId: payload.cid,
    role: membership.role,
    sessionId: session.id,
  };
}

export async function loadUserMobileCompanies(
  userId: string,
): Promise<MobileCompanyOption[]> {
  const memberships = await listActiveMembershipsByUserId(userId);
  const companies = await Promise.all(
    memberships.map(async (m) => {
      const company = await getCompanyById(m.companyId);
      if (!company) return null;
      return {
        id: company.id,
        name: company.name,
        slug: company.slug,
        role: m.role,
      } satisfies MobileCompanyOption;
    }),
  );

  return companies.filter((c): c is MobileCompanyOption => Boolean(c));
}
