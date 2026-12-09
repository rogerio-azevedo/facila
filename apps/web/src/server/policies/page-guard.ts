import "server-only";

import { forbidden, redirect } from "next/navigation";

import {
  getCurrentContext,
  type CompanyContext,
  type PlatformContext,
} from "@/server/dal/context";
import { can, type PolicyAction } from "@/server/policies";

/**
 * Valida sessão e autorização na entrada de uma página RSC da empresa,
 * ANTES de qualquer consulta DAL, retornando HTTP 403 via `forbidden()` do Next.js.
 * Preserva integralmente as verificações de servidor nas DALs e Server Actions.
 */
export async function requireCompanyPagePermission(
  action: PolicyAction,
): Promise<CompanyContext> {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.kind !== "company" || !can(ctx, action)) {
    forbidden();
  }
  return ctx;
}

export async function requireCompanyPageAnyPermission(
  actions: readonly PolicyAction[],
): Promise<CompanyContext> {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.kind !== "company" || !actions.some((action) => can(ctx, action))) {
    forbidden();
  }
  return ctx;
}

export async function requirePlatformPagePermission(
  action: PolicyAction,
): Promise<PlatformContext> {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.kind !== "platform" || !can(ctx, action)) {
    forbidden();
  }
  return ctx;
}
