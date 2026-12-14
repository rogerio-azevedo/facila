import {
  buildWhatsappWebUrl,
  escapeEmailHtml,
  renderFacilaBrandedEmail,
  resolvePublicAppBaseUrl,
} from "@/lib/billing-comms";

export function buildPublicSigningUrl(publicToken: string, baseUrl?: string | null): string {
  return `${resolvePublicAppBaseUrl(baseUrl)}/assinar/${encodeURIComponent(publicToken)}`;
}

export function buildPublicVerificationUrl(
  verificationCode: string,
  baseUrl?: string | null,
): string {
  return `${resolvePublicAppBaseUrl(baseUrl)}/verificar/${encodeURIComponent(verificationCode)}`;
}

export function buildWhatsappSigningMessage(params: {
  signerName: string;
  companyName: string;
  documentCode: string;
  documentTitle: string;
  signingUrl: string;
  isReminder?: boolean;
}): string {
  const greeting = params.isReminder
    ? `Olá, ${params.signerName}! Passando para lembrar que o documento abaixo ainda aguarda sua assinatura eletrônica:`
    : `Olá, ${params.signerName}! A *${params.companyName}* enviou um documento para sua assinatura eletrônica:`;

  return [
    greeting,
    "",
    `*Documento:* ${params.documentCode} — ${params.documentTitle}`,
    "",
    `Acesse o link seguro abaixo para ler e assinar em poucos segundos (com validade jurídica):`,
    params.signingUrl,
  ].join("\n");
}

export function buildWhatsappSigningWebUrl(params: {
  phone?: string | null;
  signerName: string;
  companyName: string;
  documentCode: string;
  documentTitle: string;
  signingUrl: string;
  isReminder?: boolean;
}): string {
  const msg = buildWhatsappSigningMessage(params);
  return buildWhatsappWebUrl(params.phone, msg);
}

type CompanyBrand = {
  name: string;
  legalName?: string | null;
  document?: string | null;
  email?: string | null;
  phone?: string | null;
  logoUrl?: string | null;
};

export function renderContractInviteEmail(params: {
  company: CompanyBrand;
  signerName: string;
  roleLabel: string;
  documentCode: string;
  documentTitle: string;
  signingUrl: string;
  expiresAt?: Date | null;
  isReminder?: boolean;
}): { subject: string; html: string; text: string } {
  const expiresLabel = params.expiresAt
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(params.expiresAt)
    : null;

  const subject = params.isReminder
    ? `Lembrete de assinatura: ${params.documentCode} — ${params.documentTitle}`
    : `Assinatura eletrônica pendente: ${params.documentCode} — ${params.documentTitle}`;

  const intro = params.isReminder
    ? `Lembramos que o documento abaixo, enviado por <strong>${escapeEmailHtml(params.company.name)}</strong>, ainda aguarda sua assinatura eletrônica como <strong>${escapeEmailHtml(params.roleLabel)}</strong>.`
    : `<strong>${escapeEmailHtml(params.company.name)}</strong> convidou você para ler e assinar eletronicamente o documento abaixo na qualidade de <strong>${escapeEmailHtml(params.roleLabel)}</strong>.`;

  const bodyHtml = `
    <p style="margin:0 0 14px;">Olá, <strong>${escapeEmailHtml(params.signerName)}</strong>.</p>
    <p style="margin:0 0 18px;">${intro}</p>

    <div style="background-color:#F4F7FB;border:1px solid #D9E2EC;border-radius:8px;padding:16px 18px;margin:0 0 20px;">
      <p style="margin:0 0 6px;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;color:#526071;">Documento para assinatura</p>
      <p style="margin:0 0 6px;font-size:16px;font-weight:700;color:#003366;">${escapeEmailHtml(params.documentTitle)}</p>
      <p style="margin:0;font-size:13px;color:#526071;">Código: <strong>${escapeEmailHtml(params.documentCode)}</strong>${
        expiresLabel ? ` · Disponível até <strong>${escapeEmailHtml(expiresLabel)}</strong>` : ""
      }</p>
    </div>

    <p style="margin:0 0 20px;">
      <a href="${escapeEmailHtml(params.signingUrl)}" style="display:inline-block;padding:13px 24px;background-color:#1976D2;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;">
        Ler e Assinar Documento
      </a>
    </p>

    <p style="margin:0;font-size:12px;color:#526071;">
      Este link é pessoal e intransferível. Durante a assinatura, enviaremos um código numérico de verificação para este e-mail para garantir sua segurança e validade jurídica (MP nº 2.200-2/2001, Lei nº 14.063/2020 e Art. 784, § 4º do CPC).
    </p>
  `;

  const html = renderFacilaBrandedEmail({
    companyName: params.company.name,
    companyLegalName: params.company.legalName,
    companyDocument: params.company.document,
    companyEmail: params.company.email,
    companyPhone: params.company.phone,
    companyLogoUrl: params.company.logoUrl,
    preheader: `${params.documentCode} — ${params.documentTitle}`,
    bodyHtml,
  });

  const text = [
    `Olá, ${params.signerName}.`,
    `${params.company.name} convidou você para assinar eletronicamente: ${params.documentCode} — ${params.documentTitle}.`,
    expiresLabel ? `Disponível até: ${expiresLabel}` : "",
    `Acesse o link pessoal para ler e assinar: ${params.signingUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { subject, html, text };
}

export function renderContractOtpEmail(params: {
  company: CompanyBrand;
  signerName: string;
  documentCode: string;
  documentTitle: string;
  otpCode: string;
  expiresMinutes: number;
}): { subject: string; html: string; text: string } {
  const subject = `Código de verificação (${params.otpCode}) — Assinatura ${params.documentCode}`;

  const bodyHtml = `
    <p style="margin:0 0 14px;">Olá, <strong>${escapeEmailHtml(params.signerName)}</strong>.</p>
    <p style="margin:0 0 16px;">Use o código abaixo para confirmar sua identidade e assinar eletronicamente o documento <strong>${escapeEmailHtml(params.documentCode)} — ${escapeEmailHtml(params.documentTitle)}</strong>:</p>

    <div style="background-color:#F4F7FB;border:2px dashed #1976D2;border-radius:10px;padding:18px;text-align:center;margin:0 0 20px;">
      <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;color:#526071;letter-spacing:0.08em;">Código de verificação</p>
      <p style="margin:0;font-family:Consolas,Monaco,monospace;font-size:32px;font-weight:700;letter-spacing:0.22em;color:#003366;">${escapeEmailHtml(params.otpCode)}</p>
      <p style="margin:8px 0 0;font-size:12px;color:#526071;">Válido por ${params.expiresMinutes} minutos</p>
    </div>

    <p style="margin:0;font-size:12px;color:#526071;">
      Se você não solicitou este código, ignore este e-mail. Nunca compartilhe seu código de assinatura com terceiros.
    </p>
  `;

  const html = renderFacilaBrandedEmail({
    companyName: params.company.name,
    companyLegalName: params.company.legalName,
    companyDocument: params.company.document,
    companyEmail: params.company.email,
    companyPhone: params.company.phone,
    companyLogoUrl: params.company.logoUrl,
    preheader: `Seu código de verificação para assinatura é ${params.otpCode}`,
    bodyHtml,
  });

  const text = [
    `Olá, ${params.signerName}.`,
    `Seu código de verificação para assinar ${params.documentCode} (${params.documentTitle}) é: ${params.otpCode}`,
    `Este código expira em ${params.expiresMinutes} minutos.`,
  ].join("\n\n");

  return { subject, html, text };
}

export function renderContractCompletedEmail(params: {
  company: CompanyBrand;
  recipientName: string;
  documentCode: string;
  documentTitle: string;
  verificationCode: string;
  verificationUrl: string;
  signedSha256: string;
}): { subject: string; html: string; text: string } {
  const subject = `Documento assinado concluído: ${params.documentCode} — ${params.documentTitle}`;

  const bodyHtml = `
    <p style="margin:0 0 14px;">Olá, <strong>${escapeEmailHtml(params.recipientName)}</strong>.</p>
    <p style="margin:0 0 18px;">Todas as assinaturas do documento <strong>${escapeEmailHtml(params.documentCode)} — ${escapeEmailHtml(params.documentTitle)}</strong> foram concluídas com sucesso. Sua via final com o Certificado de Assinaturas segue em anexo.</p>

    <div style="background-color:#E8F5E9;border:1px solid #A5D6A7;border-radius:8px;padding:14px 16px;margin:0 0 20px;">
      <p style="margin:0 0 6px;font-weight:700;color:#1B5E20;">Documento Assinado e Verificável</p>
      <p style="margin:0 0 4px;font-size:13px;color:#0F172A;">Código de verificação: <strong>${escapeEmailHtml(params.verificationCode)}</strong></p>
      <p style="margin:0;font-family:Consolas,Monaco,monospace;font-size:11px;color:#475569;word-break:break-all;">SHA-256 final: ${escapeEmailHtml(params.signedSha256)}</p>
    </div>

    <p style="margin:0 0 16px;">
      <a href="${escapeEmailHtml(params.verificationUrl)}" style="display:inline-block;padding:11px 20px;background-color:#003366;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">
        Validar Autenticidade Online
      </a>
    </p>
  `;

  const html = renderFacilaBrandedEmail({
    companyName: params.company.name,
    companyLegalName: params.company.legalName,
    companyDocument: params.company.document,
    companyEmail: params.company.email,
    companyPhone: params.company.phone,
    companyLogoUrl: params.company.logoUrl,
    preheader: `Documento ${params.documentCode} assinado por todas as partes`,
    bodyHtml,
  });

  const text = [
    `Olá, ${params.recipientName}.`,
    `Todas as assinaturas de ${params.documentCode} (${params.documentTitle}) foram concluídas.`,
    `Código de verificação: ${params.verificationCode}`,
    `SHA-256 final: ${params.signedSha256}`,
    `Validar online: ${params.verificationUrl}`,
  ].join("\n\n");

  return { subject, html, text };
}
