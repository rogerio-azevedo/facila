import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { formatCompetenceMonth } from "@/lib/billing";
import { parseNfseNumberFromAccessKey } from "@/lib/parse-nfse-access-key";
import {
  buildPublicInvoiceUrl,
  buildWhatsappBillingMessage,
  buildWhatsappWebUrl,
  renderBillingEmailContent,
  resolveClientBillingRecipients,
} from "@/lib/billing-comms";
import { computeReceivableNetBoletoAmount, getTodayYmdBrazil } from "@/lib/inter-helpers";
import type { BillingCommunicationKind } from "@/schemas/billing-communications";
import {
  ensurePublicPaymentTokenForReceivable,
  loadBoletoPdfBufferForReceivable,
  loadDanfsePdfBufferForServiceInvoice,
  loadNfseXmlBufferForServiceInvoice,
} from "@/server/billing/invoice-documents";
import { insertBillingCommunicationForCompany } from "@/server/dal/billing-communications";
import { db } from "@/server/db";
import {
  accountsReceivable,
  clients,
  companies,
  companyFinanceSettings,
  serviceInvoices,
} from "@/server/db/schema";
import { sendTransactionalEmail, type EmailAttachment } from "@/server/email/smtp-sender";

export type SendBillingEmailResult = {
  sent: boolean;
  reason?: string;
  recipients?: string[];
  publicUrl?: string;
  attachmentsCount?: number;
};

export async function sendBillingEmailForReceivable(params: {
  companyId: string;
  accountReceivableId: string;
  kind: BillingCommunicationKind;
  sentByUserId?: string | null;
}): Promise<SendBillingEmailResult> {
  const [row] = await db
    .select({
      receivable: accountsReceivable,
      client: clients,
      company: companies,
      invoice: serviceInvoices,
    })
    .from(accountsReceivable)
    .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
    .innerJoin(companies, eq(accountsReceivable.companyId, companies.id))
    .leftJoin(
      serviceInvoices,
      eq(accountsReceivable.activeServiceInvoiceId, serviceInvoices.id),
    )
    .where(
      and(
        eq(accountsReceivable.companyId, params.companyId),
        eq(accountsReceivable.id, params.accountReceivableId),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .limit(1);

  if (!row) {
    return { sent: false, reason: "Título a receber não encontrado." };
  }

  if (row.receivable.status === "canceled") {
    return { sent: false, reason: "Não é possível enviar cobrança de título cancelado." };
  }

  const recipients = resolveClientBillingRecipients(row.client);
  if (recipients.length === 0) {
    return {
      sent: false,
      reason:
        "Cliente sem e-mail financeiro cadastrado. Atualize o cadastro do cliente para enviar.",
    };
  }

  const [[settings], token] = await Promise.all([
    db
      .select()
      .from(companyFinanceSettings)
      .where(eq(companyFinanceSettings.companyId, params.companyId))
      .limit(1),
    ensurePublicPaymentTokenForReceivable({
      companyId: params.companyId,
      accountReceivableId: row.receivable.id,
      currentToken: row.receivable.publicPaymentToken,
    }),
  ]);

  const publicUrl = buildPublicInvoiceUrl(token);

  const [danfseDoc, xmlDoc, boletoDoc] = await Promise.all([
    row.invoice && row.invoice.status === "authorized"
      ? loadDanfsePdfBufferForServiceInvoice(row.invoice).catch(() => null)
      : Promise.resolve(null),
    row.invoice && row.invoice.status === "authorized"
      ? loadNfseXmlBufferForServiceInvoice(row.invoice).catch(() => null)
      : Promise.resolve(null),
    row.receivable.boletoPdfKey
      ? loadBoletoPdfBufferForReceivable(row.receivable).catch(() => null)
      : Promise.resolve(null),
  ]);

  const attachments: EmailAttachment[] = [];
  if (danfseDoc) {
    attachments.push({
      filename: danfseDoc.filename,
      content: danfseDoc.buffer,
      contentType: "application/pdf",
    });
  }
  if (xmlDoc) {
    attachments.push({
      filename: xmlDoc.filename,
      content: xmlDoc.buffer,
      contentType: "application/xml",
    });
  }
  if (boletoDoc) {
    attachments.push({
      filename: boletoDoc.filename,
      content: boletoDoc.buffer,
      contentType: "application/pdf",
    });
  }

  const grossAmount = Number(row.receivable.amount);
  const discountAmount = Number(row.receivable.unconditionalDiscount ?? 0);
  const withheldTotal = Number(row.receivable.withheldTotal ?? 0);
  const netAmount = computeReceivableNetBoletoAmount({
    amount: row.receivable.amount,
    unconditionalDiscount: row.receivable.unconditionalDiscount,
    withheldTotal: row.receivable.withheldTotal,
  });

  const rendered = renderBillingEmailContent({
    kind: params.kind,
    clientName: row.client.name,
    companyName: row.company.name,
    companyLegalName: row.company.legalName,
    companyDocument: row.company.document,
    companyEmail: row.company.email,
    companyPhone: row.company.phone,
    companyLogoUrl: row.company.logoUrl,
    description: row.receivable.description,
    competenceLabel: formatCompetenceMonth(row.receivable.competenceDate),
    grossAmount,
    netAmount,
    withheldTotal,
    discountAmount,
    dueDateYmd: row.receivable.dueDate.toISOString().slice(0, 10),
    nfseNumber:
      row.invoice && row.invoice.status === "authorized"
        ? String(parseNfseNumberFromAccessKey(row.invoice.accessKey) ?? row.invoice.dpsNumber)
        : null,
    linhaDigitavel: row.receivable.linhaDigitavel,
    pixCopyPaste: row.receivable.pixCopyPaste,
    publicUrl,
    attachmentNames: attachments.map((a) => a.filename),
  });

  try {
    const mailResult = await sendTransactionalEmail({
      to: recipients,
      bcc: settings?.billingBccEmails?.length ? settings.billingBccEmails : undefined,
      replyTo: settings?.billingReplyTo ?? row.company.email ?? undefined,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      attachments,
    });

    await db.transaction(async (tx) => {
      await insertBillingCommunicationForCompany(
        {
          companyId: params.companyId,
          accountReceivableId: row.receivable.id,
          channel: "email",
          kind: params.kind,
          recipient: recipients.join(", "),
          subject: rendered.subject,
          status: "sent",
          providerMessageId: mailResult.messageId ?? null,
          sentByUserId: params.sentByUserId ?? null,
        },
        tx,
      );

      await tx
        .update(accountsReceivable)
        .set({
          billingDocumentsSentAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(accountsReceivable.id, row.receivable.id));
    });

    return {
      sent: true,
      recipients,
      publicUrl,
      attachmentsCount: attachments.length,
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);

    await insertBillingCommunicationForCompany({
      companyId: params.companyId,
      accountReceivableId: row.receivable.id,
      channel: "email",
      kind: params.kind,
      recipient: recipients.join(", "),
      subject: rendered.subject,
      status: "failed",
      errorMessage: errMsg,
      sentByUserId: params.sentByUserId ?? null,
    });

    return {
      sent: false,
      reason: errMsg,
      recipients,
      publicUrl,
    };
  }
}

export async function preparePublicShareDataForReceivable(params: {
  companyId: string;
  accountReceivableId: string;
}): Promise<
  | {
      ok: true;
      publicUrl: string;
      whatsappUrl: string;
      recipientLabel: string;
    }
  | { ok: false; error: string }
> {
  const [row] = await db
    .select({
      receivable: accountsReceivable,
      client: clients,
      company: companies,
    })
    .from(accountsReceivable)
    .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
    .innerJoin(companies, eq(accountsReceivable.companyId, companies.id))
    .where(
      and(
        eq(accountsReceivable.companyId, params.companyId),
        eq(accountsReceivable.id, params.accountReceivableId),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .limit(1);

  if (!row) {
    return { ok: false, error: "Título a receber não encontrado." };
  }

  const token = await ensurePublicPaymentTokenForReceivable({
    companyId: params.companyId,
    accountReceivableId: row.receivable.id,
    currentToken: row.receivable.publicPaymentToken,
  });

  const publicUrl = buildPublicInvoiceUrl(token);
  const netAmount = computeReceivableNetBoletoAmount({
    amount: row.receivable.amount,
    unconditionalDiscount: row.receivable.unconditionalDiscount,
    withheldTotal: row.receivable.withheldTotal,
  });
  const dueDateYmd = row.receivable.dueDate.toISOString().slice(0, 10);
  const isOverdue =
    (row.receivable.status === "pending" || row.receivable.status === "partially_paid") &&
    dueDateYmd < getTodayYmdBrazil();

  const message = buildWhatsappBillingMessage({
    clientName: row.client.name,
    companyName: row.company.name,
    description: row.receivable.description,
    netAmount,
    dueDateYmd,
    publicUrl,
    pixCopyPaste: row.receivable.pixCopyPaste,
    linhaDigitavel: row.receivable.linhaDigitavel,
    isOverdue,
  });

  const whatsappUrl = buildWhatsappWebUrl(row.client.phone, message);
  const recipientLabel = row.client.phone?.trim()
    ? `${row.client.name} (${row.client.phone.trim()})`
    : row.client.name;

  return {
    ok: true,
    publicUrl,
    whatsappUrl,
    recipientLabel,
  };
}
