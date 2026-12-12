import { escapeEmailHtml, resolvePublicAppBaseUrl } from "@/lib/billing-comms";
import { CRM_PROPOSAL_PAYMENT_LABELS } from "@/lib/crm-helpers";

function formatBrl(amount: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(amount);
}

function formatDateBr(date: Date | string | null | undefined): string | null {
  if (!date) return null;
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(d);
}

export function buildPublicProposalUrl(token: string, baseUrl?: string | null): string {
  return `${resolvePublicAppBaseUrl(baseUrl)}/proposta/${encodeURIComponent(token)}`;
}

export function renderProposalCustomerEmail(params: {
  companyName: string;
  companyLegalName?: string | null;
  companyPhone?: string | null;
  companyEmail?: string | null;
  companyLogoUrl?: string | null;
  customerName: string;
  sellerName?: string | null;
  proposalCode: string;
  proposalTitle: string;
  validUntil?: Date | string | null;
  totalOneTimeAmount: number;
  totalMrrAmount: number;
  paymentMethod: string;
  installmentsCount: number;
  subject: string;
  message: string;
  publicUrl: string;
  includePdfAttachment?: boolean;
}): { subject: string; html: string; text: string } {
  const validLabel = formatDateBr(params.validUntil);
  const paymentLabel = CRM_PROPOSAL_PAYMENT_LABELS[params.paymentMethod] ?? params.paymentMethod;
  const safeCompany = escapeEmailHtml(params.companyName);
  const safeCode = escapeEmailHtml(params.proposalCode);
  const safeTitle = escapeEmailHtml(params.proposalTitle);
  const safeUrl = escapeEmailHtml(params.publicUrl);
  const safeMessageHtml = escapeEmailHtml(params.message).replaceAll("\n", "<br />");

  const summaryRows: string[] = [];
  if (params.totalOneTimeAmount > 0) {
    const instNote =
      params.installmentsCount > 1
        ? ` (${params.installmentsCount}x de ${formatBrl(params.totalOneTimeAmount / params.installmentsCount)} · ${paymentLabel})`
        : ` (${paymentLabel})`;
    summaryRows.push(
      `<tr>
        <td style="padding:8px 0;color:#555555;font-size:13px;">Investimento avulso</td>
        <td style="padding:8px 0;text-align:right;font-weight:700;color:#212121;font-size:14px;">${escapeEmailHtml(formatBrl(params.totalOneTimeAmount))}<span style="display:block;font-weight:400;font-size:11px;color:#666666;">${escapeEmailHtml(instNote)}</span></td>
      </tr>`,
    );
  }
  if (params.totalMrrAmount > 0) {
    summaryRows.push(
      `<tr>
        <td style="padding:8px 0;color:#555555;font-size:13px;">Investimento recorrente</td>
        <td style="padding:8px 0;text-align:right;font-weight:700;color:#1976d2;font-size:14px;">${escapeEmailHtml(formatBrl(params.totalMrrAmount))}/mês</td>
      </tr>`,
    );
  }
  if (validLabel) {
    summaryRows.push(
      `<tr>
        <td style="padding:8px 0;color:#555555;font-size:13px;">Validade da proposta</td>
        <td style="padding:8px 0;text-align:right;font-weight:600;color:#212121;font-size:13px;">${escapeEmailHtml(validLabel)}</td>
      </tr>`,
    );
  }

  const contactLine = [params.companyLegalName, params.companyPhone, params.companyEmail]
    .filter(Boolean)
    .map((part) => escapeEmailHtml(part!))
    .join(" · ");

  const logoBlock = params.companyLogoUrl
    ? `<img src="${escapeEmailHtml(params.companyLogoUrl)}" alt="${safeCompany}" style="max-height:36px;max-width:160px;object-fit:contain;margin-bottom:8px;display:block;" />`
    : "";

  const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#212121;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f5f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="background-color:#003366;padding:24px 28px;color:#ffffff;">
              ${logoBlock}
              <p style="margin:0;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#b3e5fc;">Proposta / Orçamento · ${safeCode}</p>
              <h1 style="margin:6px 0 0;font-size:20px;line-height:1.3;color:#ffffff;">${safeCompany}</h1>
              ${contactLine ? `<p style="margin:6px 0 0;font-size:12px;color:#dbeafe;">${contactLine}</p>` : ""}
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h2 style="margin:0 0 12px;font-size:17px;color:#003366;">${safeTitle}</h2>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#333333;">${safeMessageHtml}</p>

              ${
                summaryRows.length > 0
                  ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:12px 16px;margin-bottom:24px;">
                      ${summaryRows.join("")}
                    </table>`
                  : ""
              }

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="padding:4px 0 20px;">
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#1976d2;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:14px 28px;border-radius:8px;">
                      Visualizar e Aprovar Proposta / Orçamento
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:12px;line-height:1.5;color:#666666;">
                Pelo link interativo acima você confere todos os itens detalhados, pode baixar a versão em PDF${
                  params.includePdfAttachment ? " (também anexada neste e-mail)" : ""
                }, solicitar ajustes ou aprovar digitalmente em segundos.
              </p>
              <p style="margin:12px 0 0;font-size:11px;color:#888888;word-break:break-all;">
                Link direto: <a href="${safeUrl}" style="color:#1976d2;">${safeUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:16px 28px;border-top:1px solid #e5e7eb;font-size:11px;color:#666666;">
              Enviado por ${escapeEmailHtml(params.sellerName || params.companyName)} via Fácila ERP.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `${params.companyName} — Proposta / Orçamento ${params.proposalCode}`,
    params.proposalTitle,
    "",
    params.message,
    "",
    ...(params.totalOneTimeAmount > 0
      ? [`Investimento avulso: ${formatBrl(params.totalOneTimeAmount)} (${paymentLabel}, ${params.installmentsCount}x)`]
      : []),
    ...(params.totalMrrAmount > 0
      ? [`Investimento recorrente: ${formatBrl(params.totalMrrAmount)}/mês`]
      : []),
    ...(validLabel ? [`Validade: ${validLabel}`] : []),
    "",
    `Visualizar e aprovar online: ${params.publicUrl}`,
  ];

  return {
    subject: params.subject,
    html,
    text: textLines.join("\n"),
  };
}

export function renderProposalOwnerNotificationEmail(params: {
  eventKind: "viewed" | "accepted" | "rejected";
  companyName: string;
  customerName: string;
  proposalCode: string;
  proposalTitle: string;
  opportunityUrl: string;
  proposalUrl: string;
  acceptedByName?: string | null;
  acceptedByDocument?: string | null;
  rejectionReason?: string | null;
  totalOneTimeAmount: number;
  totalMrrAmount: number;
}): { subject: string; html: string; text: string } {
  const headlineMap = {
    viewed: `Cliente visualizou ${params.proposalCode}`,
    accepted: `Proposta ${params.proposalCode} APROVADA pelo cliente!`,
    rejected: `Cliente solicitou ajuste em ${params.proposalCode}`,
  };
  const accentColorMap = {
    viewed: "#1976d2",
    accepted: "#15803d",
    rejected: "#b45309",
  };
  const descriptionMap = {
    viewed: `${params.customerName} acabou de abrir a proposta/orçamento pela primeira vez. Este é um ótimo momento para fazer um contato rápido!`,
    accepted: `${params.acceptedByName || params.customerName} aprovou digitalmente a proposta/orçamento${
      params.acceptedByDocument ? ` (Doc: ${params.acceptedByDocument})` : ""
    }. Abra a negociação para concluir a venda e gerar Pedido / OS / Faturamento no ERP.`,
    rejected: `${params.customerName} solicitou um ajuste na proposta/orçamento:\n"${params.rejectionReason || "Sem detalhes"}"\n\nVocê pode gerar uma nova revisão (v2) em 1 clique.`,
  };

  const subject = `[CRM] ${headlineMap[params.eventKind]} — ${params.customerName}`;
  const accent = accentColorMap[params.eventKind];
  const desc = descriptionMap[params.eventKind];
  const safeUrl = escapeEmailHtml(params.opportunityUrl);
  const safePropUrl = escapeEmailHtml(params.proposalUrl);

  const valueParts: string[] = [];
  if (params.totalOneTimeAmount > 0) valueParts.push(`Avulso: ${formatBrl(params.totalOneTimeAmount)}`);
  if (params.totalMrrAmount > 0) valueParts.push(`Recorrente: ${formatBrl(params.totalMrrAmount)}/mês`);

  const html = `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#f5f5f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#212121;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f5f5f5;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="background-color:${accent};padding:20px 24px;color:#ffffff;">
              <p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:0.06em;opacity:0.85;">${escapeEmailHtml(params.companyName)} · Alerta Comercial</p>
              <h1 style="margin:6px 0 0;font-size:18px;color:#ffffff;">${escapeEmailHtml(headlineMap[params.eventKind])}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <p style="margin:0 0 8px;font-size:14px;font-weight:700;color:#003366;">${escapeEmailHtml(params.proposalTitle)}</p>
              <p style="margin:0 0 16px;font-size:13px;color:#555555;">Cliente: <strong>${escapeEmailHtml(params.customerName)}</strong>${
                valueParts.length > 0 ? ` · ${escapeEmailHtml(valueParts.join(" | "))}` : ""
              }</p>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.55;color:#212121;">${escapeEmailHtml(desc).replaceAll("\n", "<br />")}</p>
              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="padding-right:10px;">
                    <a href="${safeUrl}" style="display:inline-block;background-color:#003366;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:11px 18px;border-radius:6px;">Abrir Negociação</a>
                  </td>
                  <td>
                    <a href="${safePropUrl}" style="display:inline-block;background-color:#eef4fb;color:#003366;text-decoration:none;font-weight:600;font-size:13px;padding:11px 18px;border-radius:6px;">Ver Orçamento</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    headlineMap[params.eventKind],
    `Proposta: ${params.proposalCode} — ${params.proposalTitle}`,
    `Cliente: ${params.customerName}`,
    ...(valueParts.length > 0 ? [valueParts.join(" | ")] : []),
    "",
    desc,
    "",
    `Abrir negociação: ${params.opportunityUrl}`,
    `Ver orçamento: ${params.proposalUrl}`,
  ].join("\n");

  return { subject, html, text };
}
