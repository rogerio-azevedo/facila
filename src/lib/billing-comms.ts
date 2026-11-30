import { formatLinhaDigitavel } from "@/lib/inter-helpers";
import type { BillingCommunicationKind } from "@/schemas/billing-communications";

export function escapeEmailHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatBrl(amount: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

function formatYmdBr(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

/**
 * Resolve destinatários financeiros do cliente sem duplicados:
 * prioriza `billingEmails` + `financialEmail` e só cai para `email` geral se ambos estiverem vazios.
 */
export function resolveClientBillingRecipients(client: {
  billingEmails?: string[] | null;
  financialEmail?: string | null;
  email?: string | null;
}): string[] {
  const dedicated = [
    ...(client.billingEmails ?? []),
    ...(client.financialEmail ? [client.financialEmail] : []),
  ]
    .map((e) => e.trim())
    .filter(Boolean);

  const candidates =
    dedicated.length > 0
      ? dedicated
      : client.email?.trim()
        ? [client.email.trim()]
        : [];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const email of candidates) {
    const key = email.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(email);
    }
  }
  return result;
}

export function diffDaysYmd(targetYmd: string, baseYmd: string): number {
  const target = Date.parse(`${targetYmd}T00:00:00.000Z`);
  const base = Date.parse(`${baseYmd}T00:00:00.000Z`);
  if (!Number.isFinite(target) || !Number.isFinite(base)) return 0;
  return Math.round((target - base) / 86_400_000);
}

/**
 * Determina se um título em aberto deve disparar aviso na régua de cobrança hoje.
 */
export function resolveDunningKindForReceivable(params: {
  dueDateYmd: string;
  todayYmd: string;
  daysBefore: number[];
  daysAfter: number[];
}): Extract<BillingCommunicationKind, "reminder_before" | "due_today" | "overdue"> | null {
  const daysUntilDue = diffDaysYmd(params.dueDateYmd, params.todayYmd);

  if (daysUntilDue === 0) {
    return "due_today";
  }
  if (daysUntilDue > 0 && params.daysBefore.includes(daysUntilDue)) {
    return "reminder_before";
  }
  if (daysUntilDue < 0 && params.daysAfter.includes(Math.abs(daysUntilDue))) {
    return "overdue";
  }
  return null;
}

export function resolvePublicAppBaseUrl(override?: string | null): string {
  const fromOverride = override?.trim();
  if (fromOverride) return fromOverride.replace(/\/+$/, "");

  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, "");

  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProd) {
    const normalized = vercelProd.startsWith("http") ? vercelProd : `https://${vercelProd}`;
    return normalized.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

export function buildPublicInvoiceUrl(token: string, baseUrl?: string | null): string {
  return `${resolvePublicAppBaseUrl(baseUrl)}/cobranca/${encodeURIComponent(token)}`;
}

export function normalizeBrazilianWhatsappPhone(phone?: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsappBillingMessage(params: {
  clientName: string;
  companyName: string;
  description: string;
  netAmount: number;
  dueDateYmd: string;
  publicUrl: string;
  pixCopyPaste?: string | null;
  linhaDigitavel?: string | null;
  isOverdue?: boolean;
}): string {
  const amountText = formatBrl(params.netAmount);
  const dueText = formatYmdBr(params.dueDateYmd);

  const greeting = params.isOverdue
    ? `Olá, ${params.clientName}! Tudo bem? Notamos que a fatura abaixo encontra-se em aberto:`
    : `Olá, ${params.clientName}! Segue a sua fatura da *${params.companyName}*:`;

  const lines = [
    greeting,
    "",
    `*Descrição:* ${params.description}`,
    `*Valor:* ${amountText}`,
    `*Vencimento:* ${dueText}`,
    "",
    `Acesse a 2ª via online (Boleto, QR Code Pix e NFS-e):`,
    params.publicUrl,
  ];

  if (params.linhaDigitavel) {
    lines.push("", `*Linha digitável:* ${formatLinhaDigitavel(params.linhaDigitavel)}`);
  }

  if (params.pixCopyPaste) {
    lines.push("", `*Pix Copia e Cola:*`, params.pixCopyPaste);
  }

  return lines.join("\n");
}

export function buildWhatsappWebUrl(
  phone: string | null | undefined,
  message: string,
): string {
  const normalizedPhone = normalizeBrazilianWhatsappPhone(phone);
  const encodedText = encodeURIComponent(message);
  return normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;
}

export function renderFacilaBrandedEmail(params: {
  companyName: string;
  companyLegalName?: string | null;
  companyDocument?: string | null;
  companyEmail?: string | null;
  companyPhone?: string | null;
  companyLogoUrl?: string | null;
  preheader: string;
  bodyHtml: string;
}): string {
  const displayName = params.companyLegalName?.trim() || params.companyName;
  const safeLogoUrl =
    params.companyLogoUrl?.trim() &&
    /^https?:\/\//i.test(params.companyLogoUrl.trim())
      ? params.companyLogoUrl.trim()
      : null;

  const headerLogo = safeLogoUrl
    ? `<img src="${escapeEmailHtml(safeLogoUrl)}" alt="${escapeEmailHtml(params.companyName)}" style="display:block;max-height:42px;max-width:200px;border:0;" />`
    : `<span style="font-family:Arial,Helvetica,sans-serif;font-size:20px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">${escapeEmailHtml(params.companyName)}</span>`;

  const footerMeta = [
    params.companyDocument ? `CNPJ/CPF: ${params.companyDocument}` : null,
    params.companyEmail ?? null,
    params.companyPhone ?? null,
  ]
    .filter(Boolean)
    .join(" · ");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
</head>
<body style="margin:0;padding:0;background-color:#F4F7FB;">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeEmailHtml(params.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#F4F7FB;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:10px;overflow:hidden;border:1px solid #D9E2EC;">
          <tr>
            <td style="background-color:#003366;padding:22px 28px;">
              ${headerLogo}
            </td>
          </tr>
          <tr>
            <td style="background-color:#0099FF;height:4px;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0F172A;">
              ${params.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#F4F7FB;border-top:1px solid #E2E8F0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#526071;text-align:center;">
              <p style="margin:0 0 4px;font-weight:600;color:#003366;">${escapeEmailHtml(displayName)}</p>
              ${footerMeta ? `<p style="margin:0 0 6px;">${escapeEmailHtml(footerMeta)}</p>` : ""}
              <p style="margin:0;color:#94A3B8;">Enviado via Facila ERP</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderBillingEmailContent(params: {
  kind: BillingCommunicationKind;
  clientName: string;
  companyName: string;
  companyLegalName?: string | null;
  companyDocument?: string | null;
  companyEmail?: string | null;
  companyPhone?: string | null;
  companyLogoUrl?: string | null;
  description: string;
  competenceLabel: string;
  grossAmount: number;
  netAmount: number;
  withheldTotal?: number;
  discountAmount?: number;
  dueDateYmd: string;
  nfseNumber?: string | null;
  linhaDigitavel?: string | null;
  pixCopyPaste?: string | null;
  publicUrl: string;
  attachmentNames?: string[];
}): { subject: string; html: string; text: string } {
  const providerName = params.companyLegalName?.trim() || params.companyName;
  const dueText = formatYmdBr(params.dueDateYmd);
  const netText = formatBrl(params.netAmount);
  const grossText = formatBrl(params.grossAmount);
  const withheld = params.withheldTotal ?? 0;
  const discount = params.discountAmount ?? 0;
  const hasDeductions = withheld > 0 || discount > 0;

  const subjectByKind: Record<BillingCommunicationKind, string> = {
    invoice_package: params.nfseNumber
      ? `Faturamento - NFS-e nº ${params.nfseNumber} - ${providerName}`
      : `Faturamento - ${params.description} - ${providerName}`,
    manual_resend: `2ª Via de Faturamento - ${params.description} - ${providerName}`,
    reminder_before: `Lembrete de vencimento (${dueText}) - ${providerName}`,
    due_today: `Sua fatura vence hoje (${dueText}) - ${providerName}`,
    overdue: `Aviso de fatura em aberto (${dueText}) - ${providerName}`,
  };

  const introByKind: Record<BillingCommunicationKind, string> = {
    invoice_package: `Segue o resumo do seu faturamento referente à competência <strong>${escapeEmailHtml(params.competenceLabel)}</strong>:`,
    manual_resend: `Conforme solicitado, segue a 2ª via da sua cobrança referente à competência <strong>${escapeEmailHtml(params.competenceLabel)}</strong>:`,
    reminder_before: `Este é um lembrete amigável de que sua fatura vence em <strong>${escapeEmailHtml(dueText)}</strong>:`,
    due_today: `Lembramos que sua fatura abaixo <strong>vence hoje (${escapeEmailHtml(dueText)})</strong>:`,
    overdue: `Identificamos que a fatura com vencimento em <strong>${escapeEmailHtml(dueText)}</strong> ainda consta em aberto. Caso já tenha efetuado o pagamento, por favor desconsidere este aviso.`,
  };

  const subject = subjectByKind[params.kind];
  const linhaFormatted = params.linhaDigitavel
    ? formatLinhaDigitavel(params.linhaDigitavel)
    : null;

  const attachmentsList = params.attachmentNames ?? [];
  const attachmentsNote =
    attachmentsList.length > 0
      ? `Documentos anexados: ${attachmentsList.join(", ")}.`
      : "Acesse o botão acima para visualizar ou baixar a 2ª via online.";

  const bodyHtml = `
    <p style="margin:0 0 14px;">Olá, <strong>${escapeEmailHtml(params.clientName)}</strong>.</p>
    <p style="margin:0 0 18px;">${introByKind[params.kind]}</p>

    <div style="background-color:#F4F7FB;border:1px solid #D9E2EC;border-radius:8px;padding:16px 18px;margin:0 0 20px;">
      <p style="margin:0 0 6px;"><strong>Descrição:</strong> ${escapeEmailHtml(params.description)}</p>
      <p style="margin:0 0 6px;"><strong>Competência:</strong> ${escapeEmailHtml(params.competenceLabel)}</p>
      ${params.nfseNumber ? `<p style="margin:0 0 6px;"><strong>NFS-e nº:</strong> ${escapeEmailHtml(params.nfseNumber)}</p>` : ""}
      ${hasDeductions ? `<p style="margin:0 0 6px;color:#526071;"><strong>Valor bruto:</strong> ${escapeEmailHtml(grossText)}</p>` : ""}
      ${discount > 0 ? `<p style="margin:0 0 6px;color:#526071;"><strong>Desconto:</strong> -${escapeEmailHtml(formatBrl(discount))}</p>` : ""}
      ${withheld > 0 ? `<p style="margin:0 0 6px;color:#526071;"><strong>Retenções fiscais (NFS-e):</strong> -${escapeEmailHtml(formatBrl(withheld))}</p>` : ""}
      <p style="margin:0 0 6px;font-size:17px;color:#003366;"><strong>Valor a pagar:</strong> ${escapeEmailHtml(netText)}</p>
      <p style="margin:0;"><strong>Vencimento:</strong> ${escapeEmailHtml(dueText)}</p>
    </div>

    ${
      linhaFormatted
        ? `<div style="margin:0 0 14px;">
            <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#003366;">Linha digitável do boleto:</p>
            <div style="font-family:Consolas,Monaco,monospace;font-size:13px;background:#F1F5F9;border:1px solid #CBD5E1;padding:10px 12px;border-radius:6px;word-break:break-all;">${escapeEmailHtml(linhaFormatted)}</div>
          </div>`
        : ""
    }

    ${
      params.pixCopyPaste
        ? `<div style="margin:0 0 18px;">
            <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#003366;">Pix Copia e Cola:</p>
            <div style="font-family:Consolas,Monaco,monospace;font-size:12px;background:#F1F5F9;border:1px solid #CBD5E1;padding:10px 12px;border-radius:6px;word-break:break-all;">${escapeEmailHtml(params.pixCopyPaste)}</div>
          </div>`
        : ""
    }

    <p style="margin:0 0 20px;">
      <a href="${escapeEmailHtml(params.publicUrl)}" style="display:inline-block;padding:12px 22px;background-color:#0066CC;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700;font-size:14px;">
        Acessar 2ª Via Online (Boleto, Pix e NFS-e)
      </a>
    </p>

    <p style="margin:0;font-size:12px;color:#526071;">${escapeEmailHtml(attachmentsNote)}</p>
  `;

  const html = renderFacilaBrandedEmail({
    companyName: params.companyName,
    companyLegalName: params.companyLegalName,
    companyDocument: params.companyDocument,
    companyEmail: params.companyEmail,
    companyPhone: params.companyPhone,
    companyLogoUrl: params.companyLogoUrl,
    preheader: `${params.description} · ${netText} · Vencimento ${dueText}`,
    bodyHtml,
  });

  const text = [
    `Olá, ${params.clientName}.`,
    `${params.description} (Competência ${params.competenceLabel})`,
    `Valor a pagar: ${netText} | Vencimento: ${dueText}`,
    params.nfseNumber ? `NFS-e nº: ${params.nfseNumber}` : "",
    linhaFormatted ? `Linha digitável: ${linhaFormatted}` : "",
    params.pixCopyPaste ? `Pix Copia e Cola: ${params.pixCopyPaste}` : "",
    `2ª Via Online: ${params.publicUrl}`,
    attachmentsNote,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { subject, html, text };
}
