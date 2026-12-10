import "server-only";

import {
  reactivateCompanyMemberSchema,
  removeCompanyMemberSchema,
  suspendCompanyMemberSchema,
  updateCompanyMemberOperationalSchema,
  updateCompanyMemberRoleSchema,
} from "@/schemas/company-members";
import { recordCompanyAccessEventInternal } from "@/server/dal/company-access-events";
import {
  countActiveAdminsInCompany,
  deleteMemberInternal,
  getMemberById,
  lockCompanyForMemberMutation,
  lockMemberByIdForUpdate,
  reactivateMemberInternal,
  suspendMemberInternal,
  updateMemberOperationalProfileInternal,
  updateMemberRoleInternal,
} from "@/server/dal/company-members";
import { ForbiddenError, type AppContext } from "@/server/dal/context";
import { revokeMobileSessionsForUserInCompany } from "@/server/dal/mobile-sessions";
import { getUserById } from "@/server/dal/users";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export type MemberAccessServiceResult =
  | { success: true; companyId: string }
  | {
      success: false;
      error: string;
      code?: "invalid_input" | "not_found" | "last_admin_protected" | "invalid_state";
    };

export async function updateCompanyMemberRoleService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<MemberAccessServiceResult> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = updateCompanyMemberRoleSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados inválidos." };
  }

  const initial = await getMemberById(parsed.data.memberId);
  if (!initial) {
    return { success: false, code: "not_found", error: "Membro não encontrado." };
  }
  if (ctx.kind === "company" && initial.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    await lockCompanyForMemberMutation(initial.companyId, tx);
    const target = await lockMemberByIdForUpdate(parsed.data.memberId, tx);
    if (!target) {
      return { success: false as const, code: "not_found" as const, error: "Membro não encontrado." };
    }

    if (target.role === parsed.data.role) {
      return { success: true as const, companyId: target.companyId };
    }

    if (target.role === "admin" && target.status === "active" && parsed.data.role !== "admin") {
      const remainingActiveAdmins = await countActiveAdminsInCompany(
        target.companyId,
        tx,
        target.id,
      );
      if (remainingActiveAdmins < 1) {
        return {
          success: false as const,
          code: "last_admin_protected" as const,
          error: "A empresa precisa manter ao menos um administrador ativo.",
        };
      }
    }

    const updated = await updateMemberRoleInternal(target.id, parsed.data.role, tx);
    const targetUser = await getUserById(target.userId, tx);

    await recordCompanyAccessEventInternal(
      {
        companyId: target.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: target.userId,
        targetMemberId: target.id,
        targetEmail: targetUser?.email ?? null,
        eventType: "member_role_changed",
        beforeSnapshot: { role: target.role, status: target.status },
        afterSnapshot: { role: updated?.role ?? parsed.data.role, status: target.status },
      },
      tx,
    );

    return { success: true as const, companyId: target.companyId };
  });
}

export async function updateCompanyMemberOperationalService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<MemberAccessServiceResult> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = updateCompanyMemberOperationalSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados operacionais inválidos." };
  }

  const initial = await getMemberById(parsed.data.memberId);
  if (!initial) {
    return { success: false, code: "not_found", error: "Membro não encontrado." };
  }
  if (ctx.kind === "company" && initial.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  const hourlyCost =
    parsed.data.hourlyCost === undefined
      ? undefined
      : parsed.data.hourlyCost === "" || parsed.data.hourlyCost === null
        ? null
        : parsed.data.hourlyCost.toFixed(2);

  return db.transaction(async (tx) => {
    const target = await lockMemberByIdForUpdate(parsed.data.memberId, tx);
    if (!target) {
      return { success: false as const, code: "not_found" as const, error: "Membro não encontrado." };
    }

    const updated = await updateMemberOperationalProfileInternal(
      target.id,
      {
        phone: parsed.data.phone === undefined ? undefined : parsed.data.phone || null,
        hourlyCost,
        isActiveFieldTech: parsed.data.isActiveFieldTech,
      },
      tx,
    );

    const targetUser = await getUserById(target.userId, tx);
    await recordCompanyAccessEventInternal(
      {
        companyId: target.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: target.userId,
        targetMemberId: target.id,
        targetEmail: targetUser?.email ?? null,
        eventType: "member_operational_updated",
        beforeSnapshot: {
          phone: target.phone,
          isActiveFieldTech: target.isActiveFieldTech,
          hasHourlyCost: target.hourlyCost !== null,
        },
        afterSnapshot: {
          phone: updated?.phone ?? null,
          isActiveFieldTech: updated?.isActiveFieldTech ?? target.isActiveFieldTech,
          hasHourlyCost: (updated?.hourlyCost ?? null) !== null,
        },
      },
      tx,
    );

    return { success: true as const, companyId: target.companyId };
  });
}

/**
 * Suspende o vínculo do membro apenas nesta empresa preservando 100% do histórico de CRM e OS:
 * - Protege transacionalmente o último administrador ativo.
 * - Revoga imediatamente todas as `mobile_sessions` do usuário nesta empresa.
 * - Registra auditoria em `company_access_events`.
 */
export async function suspendCompanyMemberService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<MemberAccessServiceResult> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = suspendCompanyMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados inválidos para suspensão." };
  }

  const initial = await getMemberById(parsed.data.memberId);
  if (!initial) {
    return { success: false, code: "not_found", error: "Membro não encontrado." };
  }
  if (ctx.kind === "company" && initial.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    await lockCompanyForMemberMutation(initial.companyId, tx);
    const target = await lockMemberByIdForUpdate(parsed.data.memberId, tx);
    if (!target) {
      return { success: false as const, code: "not_found" as const, error: "Membro não encontrado." };
    }

    if (target.status === "suspended") {
      return {
        success: false as const,
        code: "invalid_state" as const,
        error: "Este acesso já se encontra suspenso.",
      };
    }

    if (target.role === "admin") {
      const remainingActiveAdmins = await countActiveAdminsInCompany(
        target.companyId,
        tx,
        target.id,
      );
      if (remainingActiveAdmins < 1) {
        return {
          success: false as const,
          code: "last_admin_protected" as const,
          error: "Não é possível suspender o último administrador ativo da empresa.",
        };
      }
    }

    const reason = parsed.data.reason?.trim() || null;
    await suspendMemberInternal(target.id, ctx.userId, reason, tx);
    await revokeMobileSessionsForUserInCompany(target.userId, target.companyId, tx);

    const targetUser = await getUserById(target.userId, tx);
    await recordCompanyAccessEventInternal(
      {
        companyId: target.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: target.userId,
        targetMemberId: target.id,
        targetEmail: targetUser?.email ?? null,
        eventType: "member_suspended",
        beforeSnapshot: { role: target.role, status: target.status },
        afterSnapshot: { role: target.role, status: "suspended", reason },
      },
      tx,
    );

    return { success: true as const, companyId: target.companyId };
  });
}

export async function reactivateCompanyMemberService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<MemberAccessServiceResult> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = reactivateCompanyMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados inválidos para reativação." };
  }

  const initial = await getMemberById(parsed.data.memberId);
  if (!initial) {
    return { success: false, code: "not_found", error: "Membro não encontrado." };
  }
  if (ctx.kind === "company" && initial.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    await lockCompanyForMemberMutation(initial.companyId, tx);
    const target = await lockMemberByIdForUpdate(parsed.data.memberId, tx);
    if (!target) {
      return { success: false as const, code: "not_found" as const, error: "Membro não encontrado." };
    }

    if (target.status === "active") {
      return {
        success: false as const,
        code: "invalid_state" as const,
        error: "Este acesso já está ativo.",
      };
    }

    await reactivateMemberInternal(target.id, tx);

    const targetUser = await getUserById(target.userId, tx);
    await recordCompanyAccessEventInternal(
      {
        companyId: target.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: target.userId,
        targetMemberId: target.id,
        targetEmail: targetUser?.email ?? null,
        eventType: "member_reactivated",
        beforeSnapshot: { role: target.role, status: target.status },
        afterSnapshot: { role: target.role, status: "active" },
      },
      tx,
    );

    return { success: true as const, companyId: target.companyId };
  });
}

export async function removeCompanyMemberService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<MemberAccessServiceResult> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = removeCompanyMemberSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados inválidos." };
  }

  const initial = await getMemberById(parsed.data.memberId);
  if (!initial) {
    return { success: false, code: "not_found", error: "Membro não encontrado." };
  }
  if (ctx.kind === "company" && initial.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    await lockCompanyForMemberMutation(initial.companyId, tx);
    const target = await lockMemberByIdForUpdate(parsed.data.memberId, tx);
    if (!target) {
      return { success: false as const, code: "not_found" as const, error: "Membro não encontrado." };
    }

    if (target.role === "admin" && target.status === "active") {
      const remainingActiveAdmins = await countActiveAdminsInCompany(
        target.companyId,
        tx,
        target.id,
      );
      if (remainingActiveAdmins < 1) {
        return {
          success: false as const,
          code: "last_admin_protected" as const,
          error: "Não é possível remover o único administrador ativo da empresa.",
        };
      }
    }

    const targetUser = await getUserById(target.userId, tx);
    await revokeMobileSessionsForUserInCompany(target.userId, target.companyId, tx);
    await deleteMemberInternal(target.id, tx);

    await recordCompanyAccessEventInternal(
      {
        companyId: target.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: target.userId,
        targetMemberId: target.id,
        targetEmail: targetUser?.email ?? null,
        eventType: "member_removed",
        beforeSnapshot: { role: target.role, status: target.status },
      },
      tx,
    );

    return { success: true as const, companyId: target.companyId };
  });
}
