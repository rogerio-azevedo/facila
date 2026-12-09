import "server-only";

import bcrypt from "bcryptjs";

import {
  requestMemberPasswordResetSchema,
  requestPasswordResetSchema,
  resetPasswordWithTokenSchema,
} from "@/schemas/password-reset-tokens";
import { changeOwnPasswordSchema, updateOwnProfileSchema } from "@/schemas/users";
import { generateOpaqueToken, hashOpaqueToken } from "@/server/auth/tokens";
import { getCompanyById } from "@/server/dal/companies";
import { recordCompanyAccessEventInternal } from "@/server/dal/company-access-events";
import {
  getMemberById,
  listActiveMembershipsByUserId,
} from "@/server/dal/company-members";
import { ForbiddenError, type AppContext } from "@/server/dal/context";
import { revokeAllMobileSessionsForUser } from "@/server/dal/mobile-sessions";
import {
  consumePasswordResetTokenByRawTokenAtomic,
  createPasswordResetTokenInternal,
  revokeActivePasswordResetTokensForUserInternal,
} from "@/server/dal/password-reset-tokens";
import {
  findUserByEmail,
  getUserById,
  updateUserOwnNameInternal,
  updateUserPasswordAndBumpVersionInternal,
} from "@/server/dal/users";
import { db } from "@/server/db";
import { sendPasswordResetEmail } from "@/server/email/access-emails";
import { can } from "@/server/policies";

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 60 minutos

export async function updateOwnProfileService(
  ctx: AppContext,
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = updateOwnProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Nome inválido." };
  }

  const updated = await updateUserOwnNameInternal(ctx.userId, parsed.data.name);
  if (!updated) {
    return { success: false, error: "Usuário não encontrado." };
  }

  return { success: true };
}

/**
 * Permite somente ao próprio titular alterar sua senha, exigindo a senha atual,
 * incrementando `token_version` e revogando imediatamente todas as sessões mobile.
 */
export async function changeOwnPasswordService(
  ctx: AppContext,
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = changeOwnPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados de senha inválidos." };
  }

  const user = await getUserById(ctx.userId);
  if (!user) {
    return { success: false, error: "Usuário não encontrado." };
  }

  if (user.passwordHash) {
    if (!parsed.data.currentPassword) {
      return { success: false, error: "Informe sua senha atual." };
    }
    const matches = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
    if (!matches) {
      return { success: false, error: "Senha atual incorreta." };
    }
  }

  const nextHash = await bcrypt.hash(parsed.data.newPassword, 12);

  await db.transaction(async (tx) => {
    await updateUserPasswordAndBumpVersionInternal(user.id, nextHash, tx);
    await revokeActivePasswordResetTokensForUserInternal(user.id, tx);
    await revokeAllMobileSessionsForUser(user.id, tx);

    const memberships = await listActiveMembershipsByUserId(user.id, tx);
    for (const membership of memberships) {
      await recordCompanyAccessEventInternal(
        {
          companyId: membership.companyId,
          actorUserId: user.id,
          actorLabel: user.name || user.email,
          targetUserId: user.id,
          targetMemberId: membership.id,
          targetEmail: user.email,
          eventType: "password_changed",
          metadata: { source: "self_service" },
        },
        tx,
      );
    }
  });

  return { success: true };
}

/**
 * Fluxo público ("Esqueci minha senha"): envia link de recuperação ao canal verificado (e-mail)
 * do titular sem enumerar contas existentes e sem retornar o token ao cliente.
 */
export async function requestPasswordResetByEmailService(
  input: unknown,
): Promise<{ success: true; message: string } | { success: false; error: string }> {
  const parsed = requestPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "E-mail inválido." };
  }

  const genericMessage =
    "Se existir uma conta ativa com este e-mail, enviaremos um link de redefinição válido por 60 minutos.";

  const user = await findUserByEmail(parsed.data.email);
  if (!user) {
    return { success: true, message: genericMessage };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await db.transaction(async (tx) => {
    await revokeActivePasswordResetTokensForUserInternal(user.id, tx);
    await createPasswordResetTokenInternal(
      {
        userId: user.id,
        tokenHash,
        requestedByUserId: user.id,
        expiresAt,
      },
      tx,
    );
  });

  const mailRes = await sendPasswordResetEmail({
    toEmail: user.email,
    userName: user.name,
    resetPath: `/reset-password/${rawToken}`,
    expiresAt,
  });

  if (!mailRes.sent) {
    return {
      success: false,
      error:
        mailRes.error ??
        "Não foi possível enviar o e-mail de recuperação. Verifique a configuração de transporte de e-mail.",
    };
  }

  return { success: true, message: genericMessage };
}

/**
 * Disparo assistido por administrador (`company-members:manage`):
 * gera token de uso único e envia exclusivamente para o e-mail verificado do titular —
 * NUNCA altera a senha diretamente e NUNCA devolve o link ao administrador.
 */
export async function requestMemberPasswordResetService(
  ctx: AppContext,
  input: unknown,
  actorLabel?: string | null,
): Promise<{ success: true; message: string } | { success: false; error: string }> {
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const parsed = requestMemberPasswordResetSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Membro inválido." };
  }

  const member = await getMemberById(parsed.data.memberId);
  if (!member) {
    return { success: false, error: "Membro não encontrado." };
  }

  if (ctx.kind === "company" && member.companyId !== ctx.companyId) {
    throw new ForbiddenError();
  }

  const [targetUser, company] = await Promise.all([
    getUserById(member.userId),
    getCompanyById(member.companyId),
  ]);
  if (!targetUser) {
    return { success: false, error: "Usuário não encontrado." };
  }

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await db.transaction(async (tx) => {
    await revokeActivePasswordResetTokensForUserInternal(targetUser.id, tx);
    await createPasswordResetTokenInternal(
      {
        userId: targetUser.id,
        tokenHash,
        requestedByUserId: ctx.userId,
        expiresAt,
      },
      tx,
    );
    await recordCompanyAccessEventInternal(
      {
        companyId: member.companyId,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        isActingAs: ctx.kind === "company" ? ctx.isActingAs : false,
        targetUserId: targetUser.id,
        targetMemberId: member.id,
        targetEmail: targetUser.email,
        eventType: "password_reset_requested",
        metadata: { channel: "verified_email" },
      },
      tx,
    );
  });

  const mailRes = await sendPasswordResetEmail({
    toEmail: targetUser.email,
    userName: targetUser.name,
    resetPath: `/reset-password/${rawToken}`,
    expiresAt,
    initiatedByAdminCompanyName: company?.name ?? "sua empresa",
  });

  if (!mailRes.sent) {
    return {
      success: false,
      error:
        mailRes.error ??
        "Não foi possível enviar o link de recuperação para o e-mail do usuário.",
    };
  }

  return {
    success: true,
    message: `Link de redefinição enviado para o e-mail verificado de ${targetUser.email}.`,
  };
}

/**
 * Consumo atômico do token de recuperação pelo titular da conta:
 * atualiza senha, incrementa `token_version` e revoga todas as sessões mobile.
 */
export async function resetPasswordWithTokenService(
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const parsed = resetPasswordWithTokenSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const nextHash = await bcrypt.hash(parsed.data.newPassword, 12);

  return db.transaction(async (tx) => {
    const consumed = await consumePasswordResetTokenByRawTokenAtomic(parsed.data.token, tx);
    if (!consumed) {
      return {
        success: false as const,
        error: "Link de recuperação inválido, expirado ou já utilizado.",
      };
    }

    const updatedUser = await updateUserPasswordAndBumpVersionInternal(
      consumed.userId,
      nextHash,
      tx,
    );
    if (!updatedUser) {
      return { success: false as const, error: "Conta não encontrada." };
    }

    await revokeActivePasswordResetTokensForUserInternal(consumed.userId, tx);
    await revokeAllMobileSessionsForUser(consumed.userId, tx);

    const memberships = await listActiveMembershipsByUserId(consumed.userId, tx);
    for (const membership of memberships) {
      await recordCompanyAccessEventInternal(
        {
          companyId: membership.companyId,
          actorUserId: updatedUser.id,
          actorLabel: updatedUser.name || updatedUser.email,
          targetUserId: updatedUser.id,
          targetMemberId: membership.id,
          targetEmail: updatedUser.email,
          eventType: "password_changed",
          metadata: { source: "verified_reset_token" },
        },
        tx,
      );
    }

    return { success: true as const };
  });
}
