import "server-only";

import type { CompanyRole } from "@facila/shared";

import { companyRoleLabels } from "@/schemas/company-members";
import { getMailTransportStatus, sendTransactionalEmail } from "@/server/email/smtp-sender";

function resolveAppBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    process.env.NEXTAUTH_URL?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export type AccessEmailDispatchResult = {
  attempted: boolean;
  sent: boolean;
  provider: "smtp" | "webhook" | "none";
  error?: string;
};

/**
 * Envia e-mail de convite quando o transporte SMTP/webhook existente estiver configurado.
 * Nunca bloqueia a geração do link caso o transporte não esteja configurado.
 */
export async function trySendCompanyInvitationEmail(params: {
  toEmail: string;
  companyName: string;
  role: CompanyRole;
  invitePath: string;
  invitedByName?: string | null;
  expiresAt: Date;
  isResend?: boolean;
}): Promise<AccessEmailDispatchResult> {
  const status = getMailTransportStatus();
  if (!status.configured) {
    return { attempted: false, sent: false, provider: "none" };
  }

  const fullUrl = `${resolveAppBaseUrl()}${params.invitePath}`;
  const roleLabel = companyRoleLabels[params.role];
  const expiresLabel = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(params.expiresAt);

  const safeCompany = escapeHtml(params.companyName);
  const safeRole = escapeHtml(roleLabel);
  const safeInviter = params.invitedByName ? escapeHtml(params.invitedByName) : null;
  const subject = params.isResend
    ? `Novo link de convite — ${params.companyName} (Facila)`
    : `Convite de acesso — ${params.companyName} (Facila)`;

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #002244; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #003366; margin-bottom: 8px;">Você foi convidado para o Facila</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        ${safeInviter ? `<strong>${safeInviter}</strong> convidou você` : "Você recebeu um convite"} para acessar a empresa
        <strong>${safeCompany}</strong> com o perfil <strong>${safeRole}</strong>.
      </p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(fullUrl)}" style="display: inline-block; background-color: #0066CC; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          Aceitar convite e acessar
        </a>
      </p>
      <p style="font-size: 12px; color: #64748B;">
        Este link é pessoal, de uso único e válido até ${escapeHtml(expiresLabel)}.
        Caso não reconheça este convite, basta ignorar esta mensagem.
      </p>
      <p style="font-size: 11px; color: #94A3B8; word-break: break-all;">
        Link direto: ${escapeHtml(fullUrl)}
      </p>
    </div>
  `.trim();

  const text = [
    `Você foi convidado para acessar a empresa ${params.companyName} no Facila como ${roleLabel}.`,
    `Acesse o link (válido até ${expiresLabel}): ${fullUrl}`,
    "Se você não reconhece este convite, ignore esta mensagem.",
  ].join("\n\n");

  try {
    const res = await sendTransactionalEmail({
      to: params.toEmail,
      subject,
      html,
      text,
    });
    return { attempted: true, sent: true, provider: res.provider };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      provider: status.provider,
      error: err instanceof Error ? err.message : "Falha ao enviar e-mail de convite.",
    };
  }
}

/**
 * Envia link de recuperação de senha exclusivamente para o e-mail verificado do titular.
 * Requer transporte configurado — nunca retorna o token ao solicitante.
 */
export async function sendPasswordResetEmail(params: {
  toEmail: string;
  userName?: string | null;
  resetPath: string;
  expiresAt: Date;
  initiatedByAdminCompanyName?: string | null;
}): Promise<AccessEmailDispatchResult> {
  const status = getMailTransportStatus();
  if (!status.configured) {
    return {
      attempted: false,
      sent: false,
      provider: "none",
      error:
        "Transporte de e-mail não configurado no ambiente. Configure SMTP ou MAIL_WEBHOOK_URL para enviar recuperação de senha.",
    };
  }

  const fullUrl = `${resolveAppBaseUrl()}${params.resetPath}`;
  const safeName = params.userName ? escapeHtml(params.userName) : "usuário";
  const expiresLabel = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(params.expiresAt);

  const originText = params.initiatedByAdminCompanyName
    ? `Um administrador de <strong>${escapeHtml(params.initiatedByAdminCompanyName)}</strong> solicitou o envio de um link de redefinição de senha para sua conta Facila.`
    : "Recebemos uma solicitação para redefinir a senha da sua conta Facila.";

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #002244; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="color: #003366; margin-bottom: 8px;">Redefinição de senha — Facila</h2>
      <p style="font-size: 14px; line-height: 1.6; color: #334155;">
        Olá, ${safeName}. ${originText}
      </p>
      <p style="margin: 24px 0;">
        <a href="${escapeHtml(fullUrl)}" style="display: inline-block; background-color: #0066CC; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">
          Definir nova senha
        </a>
      </p>
      <p style="font-size: 12px; color: #64748B;">
        Este link é de uso único e expira em ${escapeHtml(expiresLabel)}. Ao definir uma nova senha, todas as sessões anteriores serão encerradas por segurança.
        Se você não solicitou esta alteração, ignore este e-mail.
      </p>
      <p style="font-size: 11px; color: #94A3B8; word-break: break-all;">
        Link direto: ${escapeHtml(fullUrl)}
      </p>
    </div>
  `.trim();

  const text = [
    `Olá, ${params.userName || "usuário"}.`,
    params.initiatedByAdminCompanyName
      ? `Um administrador de ${params.initiatedByAdminCompanyName} solicitou o envio de um link de redefinição de senha para sua conta Facila.`
      : "Recebemos uma solicitação para redefinir a senha da sua conta Facila.",
    `Acesse o link (uso único, válido até ${expiresLabel}): ${fullUrl}`,
    "Ao redefinir a senha, todas as sessões anteriores serão encerradas.",
  ].join("\n\n");

  try {
    const res = await sendTransactionalEmail({
      to: params.toEmail,
      subject: "Redefinição de senha — Facila",
      html,
      text,
    });
    return { attempted: true, sent: true, provider: res.provider };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      provider: status.provider,
      error: err instanceof Error ? err.message : "Falha ao enviar e-mail de recuperação.",
    };
  }
}
