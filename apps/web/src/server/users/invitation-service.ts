import "server-only";

import type { CompanyRole } from "@facila/shared";
import bcrypt from "bcryptjs";

import {
  acceptCompanyInvitationSchema,
  createCompanyInvitationSchema,
  resendCompanyInvitationSchema,
  revokeCompanyInvitationSchema,
} from "@/schemas/company-invitations";
import { companyRoleLabels } from "@/schemas/company-members";
import { strongPasswordSchema } from "@/schemas/users";
import { generateOpaqueToken, hashOpaqueToken } from "@/server/auth/tokens";
import { getCompanyById } from "@/server/dal/companies";
import { recordCompanyAccessEventInternal } from "@/server/dal/company-access-events";
import {
  createInvitationInternal,
  findActiveUnrevokedInvitationInternal,
  lockInvitationByIdForUpdate,
  lockInvitationByRawTokenForUpdate,
  markInvitationAcceptedAtomicInternal,
  revokeInvitationAtomicInternal,
} from "@/server/dal/company-invitations";
import {
  addMember,
  getMembership,
  lockCompanyForMemberMutation,
} from "@/server/dal/company-members";
import { ForbiddenError, type AppContext } from "@/server/dal/context";
import {
  createUser,
  findUserByEmail,
  updateUserLastActiveCompanyInternal,
} from "@/server/dal/users";
import { db } from "@/server/db";
import {
  trySendCompanyInvitationEmail,
  type AccessEmailDispatchResult,
} from "@/server/email/access-emails";
import { can } from "@/server/policies";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InvitationIssueResult =
  | {
      success: true;
      invitationId: string;
      inviteUrl: string;
      expiresAt: string;
      emailDelivery: AccessEmailDispatchResult;
    }
  | {
      success: false;
      error: string;
      code?:
        | "invalid_input"
        | "already_active_member"
        | "suspended_member"
        | "pending_invitation_exists"
        | "not_found"
        | "already_accepted"
        | "already_revoked";
      existingInvitationId?: string;
    };

export async function createCompanyInvitationService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<InvitationIssueResult> {
  if (!can(ctx, "company-invitations:manage")) {
    throw new ForbiddenError();
  }

  const parsed = createCompanyInvitationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      code: "invalid_input",
      error:
        parsed.error.issues[0]?.message ??
        "Informe um e-mail válido e selecione explicitamente o perfil de acesso.",
    };
  }

  let companyId: string;
  if (ctx.kind === "platform") {
    if (!parsed.data.companyId) {
      return { success: false, code: "invalid_input", error: "ID da empresa é obrigatório." };
    }
    companyId = parsed.data.companyId;
  } else {
    companyId = ctx.companyId;
  }

  const company = await getCompanyById(companyId);
  if (!company) {
    return { success: false, code: "not_found", error: "Empresa não encontrada." };
  }

  const email = parsed.data.email.trim().toLowerCase();
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const txResult = await db.transaction(async (tx) => {
    await lockCompanyForMemberMutation(companyId, tx);

    const existingUser = await findUserByEmail(email, tx);
    if (existingUser) {
      const existingMembership = await getMembership(existingUser.id, companyId, tx);
      if (existingMembership) {
        if (existingMembership.status === "suspended") {
          return {
            success: false as const,
            code: "suspended_member" as const,
            error:
              "Este usuário já possui vínculo suspenso nesta empresa. Reative o acesso diretamente na lista de Usuários.",
          };
        }
        return {
          success: false as const,
          code: "already_active_member" as const,
          error: "Este usuário já faz parte ativa desta empresa.",
        };
      }
    }

    const existingOpen = await findActiveUnrevokedInvitationInternal(email, companyId, tx);
    if (existingOpen) {
      const now = new Date();
      if (existingOpen.expiresAt <= now) {
        // Expirado mas ainda não revogado: revoga automaticamente para emitir um novo limpo
        await revokeInvitationAtomicInternal(existingOpen.id, companyId, ctx.userId, tx);
      } else {
        return {
          success: false as const,
          code: "pending_invitation_exists" as const,
          existingInvitationId: existingOpen.id,
          error: `Já existe um convite pendente para ${email} como ${companyRoleLabels[existingOpen.role]}. Use a opção Reenviar na aba Convites para emitir um novo link ou alterar o perfil.`,
        };
      }
    }

    const created = await createInvitationInternal(
      {
        companyId,
        email,
        role: parsed.data.role,
        tokenHash,
        invitedByUserId: ctx.userId,
        expiresAt,
      },
      tx,
    );

    await recordCompanyAccessEventInternal(
      {
        companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetInvitationId: created.id,
        targetEmail: email,
        eventType: "invitation_created",
        afterSnapshot: {
          role: created.role,
          expiresAt: created.expiresAt.toISOString(),
        },
      },
      tx,
    );

    return { success: true as const, invitation: created };
  });

  if (!txResult.success) {
    return txResult;
  }

  const inviteUrl = `/invite/${rawToken}`;
  const emailDelivery = await trySendCompanyInvitationEmail({
    toEmail: email,
    companyName: company.name,
    role: parsed.data.role,
    invitePath: inviteUrl,
    invitedByName: actorLabel ?? null,
    expiresAt,
    isResend: false,
  });

  return {
    success: true,
    invitationId: txResult.invitation.id,
    inviteUrl,
    expiresAt: expiresAt.toISOString(),
    emailDelivery,
  };
}

/**
 * Reemite um convite pendente ou expirado: revoga o token anterior e gera novo `tokenHash`
 * com nova validade (7 dias) em uma única transação, retornando o link uma única vez.
 */
export async function resendCompanyInvitationService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<InvitationIssueResult> {
  if (!can(ctx, "company-invitations:manage")) {
    throw new ForbiddenError();
  }

  const parsed = resendCompanyInvitationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "Dados inválidos para reenvio." };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);

  const txResult = await db.transaction(async (tx) => {
    const existing = await lockInvitationByIdForUpdate(parsed.data.invitationId, tx);
    if (!existing) {
      return { success: false as const, code: "not_found" as const, error: "Convite não encontrado." };
    }

    if (ctx.kind === "company" && existing.companyId !== ctx.companyId) {
      throw new ForbiddenError();
    }

    if (existing.acceptedAt) {
      return {
        success: false as const,
        code: "already_accepted" as const,
        error: "Este convite já foi aceito e não pode ser reenviado.",
      };
    }

    await lockCompanyForMemberMutation(existing.companyId, tx);

    const existingUser = await findUserByEmail(existing.email, tx);
    if (existingUser) {
      const existingMembership = await getMembership(existingUser.id, existing.companyId, tx);
      if (existingMembership) {
        return {
          success: false as const,
          code:
            existingMembership.status === "suspended"
              ? ("suspended_member" as const)
              : ("already_active_member" as const),
          error:
            existingMembership.status === "suspended"
              ? "Este usuário já possui vínculo suspenso nesta empresa. Reative o acesso na lista de membros."
              : "Este usuário já faz parte ativa desta empresa.",
        };
      }
    }

    // Revoga o convite atual se ainda não estiver revogado (e qualquer outro aberto do mesmo e-mail)
    if (!existing.revokedAt) {
      await revokeInvitationAtomicInternal(existing.id, existing.companyId, ctx.userId, tx);
    } else {
      const otherOpen = await findActiveUnrevokedInvitationInternal(
        existing.email,
        existing.companyId,
        tx,
      );
      if (otherOpen) {
        await revokeInvitationAtomicInternal(otherOpen.id, existing.companyId, ctx.userId, tx);
      }
    }

    const nextRole = parsed.data.role ?? existing.role;
    const reissued = await createInvitationInternal(
      {
        companyId: existing.companyId,
        email: existing.email,
        role: nextRole,
        tokenHash,
        invitedByUserId: ctx.userId,
        expiresAt,
        resentCount: existing.resentCount + 1,
      },
      tx,
    );

    await recordCompanyAccessEventInternal(
      {
        companyId: existing.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetInvitationId: reissued.id,
        targetEmail: reissued.email,
        eventType: "invitation_resent",
        beforeSnapshot: {
          previousInvitationId: existing.id,
          role: existing.role,
        },
        afterSnapshot: {
          role: reissued.role,
          resentCount: reissued.resentCount,
          expiresAt: reissued.expiresAt.toISOString(),
        },
      },
      tx,
    );

    return { success: true as const, invitation: reissued };
  });

  if (!txResult.success) {
    return txResult;
  }

  const company = await getCompanyById(txResult.invitation.companyId);
  const inviteUrl = `/invite/${rawToken}`;
  const emailDelivery = await trySendCompanyInvitationEmail({
    toEmail: txResult.invitation.email,
    companyName: company?.name ?? "Facila ERP",
    role: txResult.invitation.role,
    invitePath: inviteUrl,
    invitedByName: actorLabel ?? null,
    expiresAt,
    isResend: true,
  });

  return {
    success: true,
    invitationId: txResult.invitation.id,
    inviteUrl,
    expiresAt: expiresAt.toISOString(),
    emailDelivery,
  };
}

export async function revokeCompanyInvitationService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<{ success: true; companyId: string } | { success: false; error: string; code?: string }> {
  if (!can(ctx, "company-invitations:manage")) {
    throw new ForbiddenError();
  }

  const parsed = revokeCompanyInvitationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, code: "invalid_input", error: "ID do convite inválido." };
  }

  return db.transaction(async (tx) => {
    const existing = await lockInvitationByIdForUpdate(parsed.data.invitationId, tx);
    if (!existing) {
      return { success: false as const, code: "not_found", error: "Convite não encontrado." };
    }

    if (ctx.kind === "company" && existing.companyId !== ctx.companyId) {
      throw new ForbiddenError();
    }

    if (existing.acceptedAt) {
      return {
        success: false as const,
        code: "already_accepted",
        error: "Este convite já foi aceito; suspenda o acesso na lista de membros se necessário.",
      };
    }

    if (existing.revokedAt) {
      return { success: false as const, code: "already_revoked", error: "Este convite já foi revogado." };
    }

    const revoked = await revokeInvitationAtomicInternal(
      existing.id,
      existing.companyId,
      ctx.userId,
      tx,
    );
    if (!revoked) {
      return {
        success: false as const,
        code: "conflict",
        error: "O convite mudou de estado durante a operação. Recarregue e tente novamente.",
      };
    }

    await recordCompanyAccessEventInternal(
      {
        companyId: existing.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetInvitationId: existing.id,
        targetEmail: existing.email,
        eventType: "invitation_revoked",
        beforeSnapshot: { role: existing.role },
      },
      tx,
    );

    return { success: true as const, companyId: existing.companyId };
  });
}

export type AcceptInvitationServiceResult =
  | {
      success: true;
      userId: string;
      email: string;
      companyId: string;
      role: CompanyRole;
      isNewUser: boolean;
      usedCurrentSession: boolean;
    }
  | {
      success: false;
      error: string;
      code:
        | "invalid_input"
        | "not_found"
        | "already_accepted"
        | "revoked"
        | "expired"
        | "password_required"
        | "invalid_password"
        | "social_login_required"
        | "weak_password"
        | "suspended_member"
        | "conflict";
    };

/**
 * Consumo transacional e à prova de corrida de convite (conta nova ou existente multiempresa):
 * - Trava o convite (`FOR UPDATE`) e o marca aceito de forma atômica.
 * - Atualiza `user.last_active_company_id = invitation.companyId` para que a empresa do convite
 *   seja imediatamente o contexto ativo após o aceite (mesmo se a conta já pertencer a outras empresas).
 */
export async function acceptCompanyInvitationService(
  input: unknown,
  currentSessionUserId?: string | null,
): Promise<AcceptInvitationServiceResult> {
  const parsed = acceptCompanyInvitationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      code: "invalid_input",
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para aceitar o convite.",
    };
  }

  return db.transaction(async (tx) => {
    const invitation = await lockInvitationByRawTokenForUpdate(parsed.data.token, tx);
    if (!invitation) {
      return { success: false as const, code: "not_found" as const, error: "Convite não encontrado." };
    }

    if (invitation.acceptedAt) {
      return {
        success: false as const,
        code: "already_accepted" as const,
        error: "Este convite já foi utilizado.",
      };
    }

    if (invitation.revokedAt) {
      return {
        success: false as const,
        code: "revoked" as const,
        error: "Este convite foi cancelado pelo administrador.",
      };
    }

    if (new Date() > invitation.expiresAt) {
      return {
        success: false as const,
        code: "expired" as const,
        error: "Este convite expirou. Solicite um novo link ao administrador.",
      };
    }

    const normalizedEmail = invitation.email.trim().toLowerCase();
    const existingUser = await findUserByEmail(normalizedEmail, tx);

    let resolvedUserId: string;
    let isNewUser = false;
    let usedCurrentSession = false;

    if (existingUser) {
      if (currentSessionUserId && currentSessionUserId === existingUser.id) {
        usedCurrentSession = true;
      } else {
        if (!parsed.data.password) {
          return {
            success: false as const,
            code: "password_required" as const,
            error: "Informe sua senha atual para aceitar o convite.",
          };
        }
        if (!existingUser.passwordHash) {
          return {
            success: false as const,
            code: "social_login_required" as const,
            error: "Conta vinculada a login social. Entre com Google para aceitar este convite.",
          };
        }
        const passwordMatches = await bcrypt.compare(
          parsed.data.password,
          existingUser.passwordHash,
        );
        if (!passwordMatches) {
          return {
            success: false as const,
            code: "invalid_password" as const,
            error: "Senha incorreta.",
          };
        }
      }

      const existingMembership = await getMembership(existingUser.id, invitation.companyId, tx);
      if (existingMembership?.status === "suspended") {
        return {
          success: false as const,
          code: "suspended_member" as const,
          error:
            "Seu acesso anterior nesta empresa encontra-se suspenso. Solicite a reativação ao administrador.",
        };
      }

      if (!existingMembership) {
        await addMember(
          {
            companyId: invitation.companyId,
            userId: existingUser.id,
            role: invitation.role,
          },
          tx,
        );
      }

      await updateUserLastActiveCompanyInternal(existingUser.id, invitation.companyId, tx);
      resolvedUserId = existingUser.id;
    } else {
      if (!parsed.data.name || parsed.data.name.trim().length < 2) {
        return {
          success: false as const,
          code: "invalid_input" as const,
          error: "Por favor, informe seu nome completo.",
        };
      }
      const passwordCheck = strongPasswordSchema.safeParse(parsed.data.password ?? "");
      if (!passwordCheck.success) {
        return {
          success: false as const,
          code: "weak_password" as const,
          error:
            passwordCheck.error.issues[0]?.message ??
            "A senha deve ter ao menos 8 caracteres, incluindo letras e números.",
        };
      }

      const newUser = await createUser(
        {
          name: parsed.data.name.trim(),
          email: normalizedEmail,
          password: passwordCheck.data,
          platformRole: "user",
          lastActiveCompanyId: invitation.companyId,
        },
        tx,
      );

      await addMember(
        {
          companyId: invitation.companyId,
          userId: newUser.id,
          role: invitation.role,
        },
        tx,
      );

      resolvedUserId = newUser.id;
      isNewUser = true;
    }

    const accepted = await markInvitationAcceptedAtomicInternal(invitation.id, resolvedUserId, tx);
    if (!accepted) {
      throw new Error("CONCURRENT_INVITATION_CONFLICT");
    }

    await recordCompanyAccessEventInternal(
      {
        companyId: invitation.companyId,
        actorUserId: resolvedUserId,
        actorLabel: parsed.data.name?.trim() || existingUser?.name || normalizedEmail,
        targetUserId: resolvedUserId,
        targetInvitationId: invitation.id,
        targetEmail: normalizedEmail,
        eventType: "invitation_accepted",
        afterSnapshot: {
          role: invitation.role,
          isNewUser,
        },
      },
      tx,
    );

    return {
      success: true as const,
      userId: resolvedUserId,
      email: normalizedEmail,
      companyId: invitation.companyId,
      role: invitation.role,
      isNewUser,
      usedCurrentSession,
    };
  });
}
