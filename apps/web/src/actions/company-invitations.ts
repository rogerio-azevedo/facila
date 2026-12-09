"use server";

import { revalidatePath } from "next/cache";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { redirect } from "next/navigation";

import { auth, signIn, updateSession } from "@/server/auth";
import { getCurrentContext, requireAuthContext } from "@/server/dal/context";
import { getHomePathForCompanyRole } from "@/server/dal/users";
import type { AccessEmailDispatchResult } from "@/server/email/access-emails";
import {
  acceptCompanyInvitationService,
  createCompanyInvitationService,
  resendCompanyInvitationService,
  revokeCompanyInvitationService,
} from "@/server/users/invitation-service";

export type CompanyInvitationActionResult = {
  success?: boolean;
  error?: string;
  code?: string;
  invitationId?: string;
  /** Retornado exclusivamente na criação ou reemissão — nunca em listagens. */
  inviteUrl?: string;
  expiresAt?: string;
  emailDelivery?: AccessEmailDispatchResult;
};

export async function createCompanyInvitationAction(
  input: unknown,
): Promise<CompanyInvitationActionResult> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await createCompanyInvitationService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");

  return {
    success: true,
    invitationId: res.invitationId,
    inviteUrl: res.inviteUrl,
    expiresAt: res.expiresAt,
    emailDelivery: res.emailDelivery,
  };
}

export async function resendCompanyInvitationAction(
  input: unknown,
): Promise<CompanyInvitationActionResult> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await resendCompanyInvitationService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");

  return {
    success: true,
    invitationId: res.invitationId,
    inviteUrl: res.inviteUrl,
    expiresAt: res.expiresAt,
    emailDelivery: res.emailDelivery,
  };
}

export async function revokeCompanyInvitationAction(
  input: unknown,
): Promise<{ success?: boolean; error?: string }> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const res = await revokeCompanyInvitationService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");

  return { success: true };
}

export async function acceptCompanyInvitationAction(
  input: unknown,
): Promise<{ success?: boolean; error?: string; code?: string }> {
  const currentCtx = await getCurrentContext();

  try {
    const res = await acceptCompanyInvitationService(input, currentCtx?.userId ?? null);
    if (!res.success) {
      return { error: res.error, code: res.code };
    }

    const landingPath = getHomePathForCompanyRole(res.role);

    if (res.usedCurrentSession) {
      // Conta existente já autenticada como o próprio convidado: alterna imediatamente
      // o contexto ativo da sessão para a empresa do convite (rederivando papel no banco).
      await updateSession({
        user: {
          activeCompanyId: res.companyId,
          isActingAs: false,
        },
      });
      revalidatePath("/dashboard");
      revalidatePath("/crm");
      revalidatePath("/field");
      revalidatePath("/users");
      redirect(landingPath);
    }

    // Conta nova ou existente autenticando agora: `user.lastActiveCompanyId` já foi gravado
    // na transação com `res.companyId`, garantindo entrada imediata na empresa do convite.
    const rawPassword =
      input && typeof input === "object" && "password" in input
        ? String((input as { password?: unknown }).password ?? "")
        : "";

    await signIn("credentials", {
      email: res.email,
      password: rawPassword,
      redirectTo: landingPath,
    });
  } catch (error) {
    if (isRedirectError(error)) {
      throw error;
    }
    console.error("Erro ao aceitar convite:", error);
    return { error: "Não foi possível concluir o acesso ao convite. Tente novamente." };
  }

  return { success: true };
}
