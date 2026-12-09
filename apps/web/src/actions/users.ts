"use server";

import { revalidatePath } from "next/cache";

import { auth, signOut } from "@/server/auth";
import { requireAuthContext } from "@/server/dal/context";
import {
  changeOwnPasswordService,
  requestMemberPasswordResetService,
  requestPasswordResetByEmailService,
  resetPasswordWithTokenService,
  updateOwnProfileService,
} from "@/server/users/password-service";

export type UserActionState = {
  success?: boolean;
  error?: string;
  message?: string;
};

/**
 * Atualização do nome global — estritamente pelo próprio titular da conta.
 */
export async function updateOwnProfileAction(input: unknown): Promise<UserActionState> {
  const ctx = await requireAuthContext();
  const res = await updateOwnProfileService(ctx, input);
  if (!res.success) {
    return { error: res.error };
  }

  revalidatePath("/account");
  revalidatePath("/users");
  return { success: true, message: "Perfil atualizado com sucesso." };
}

/**
 * Troca de senha da identidade global — estritamente pelo próprio titular.
 * Incrementa `token_version`, revoga sessões mobile e encerra a sessão atual para reautenticação limpa.
 */
export async function changeOwnPasswordAction(input: unknown): Promise<UserActionState> {
  const ctx = await requireAuthContext();
  const res = await changeOwnPasswordService(ctx, input);
  if (!res.success) {
    return { error: res.error };
  }

  await signOut({ redirectTo: "/login?reason=password-changed" });
  return { success: true };
}

/**
 * Fluxo público ("Esqueci minha senha"): envia link de recuperação para o e-mail verificado do titular.
 */
export async function requestPasswordResetAction(input: unknown): Promise<UserActionState> {
  const res = await requestPasswordResetByEmailService(input);
  if (!res.success) {
    return { error: res.error };
  }
  return { success: true, message: res.message };
}

/**
 * Disparo assistido pelo administrador (`company-members:manage`):
 * envia o link de recuperação apenas ao e-mail verificado do titular, sem expor token nem alterar senha diretamente.
 */
export async function requestMemberPasswordResetAction(input: unknown): Promise<UserActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await requestMemberPasswordResetService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  return { success: true, message: res.message };
}

/**
 * Redefinição pública pelo link de uso único enviado ao e-mail do titular.
 */
export async function resetPasswordWithTokenAction(input: unknown): Promise<UserActionState> {
  const res = await resetPasswordWithTokenService(input);
  if (!res.success) {
    return { error: res.error };
  }
  return {
    success: true,
    message: "Senha redefinida com sucesso! Faça login com sua nova senha.",
  };
}
