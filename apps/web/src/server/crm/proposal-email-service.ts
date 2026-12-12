import "server-only";

import { eq } from "drizzle-orm";

import { resolvePublicAppBaseUrl } from "@/lib/billing-comms";
import {
  buildPublicProposalUrl,
  renderProposalCustomerEmail,
  renderProposalOwnerNotificationEmail,
} from "@/lib/crm-proposal-email";
import type {
  LogCrmProposalWhatsappSendInput,
  SendCrmProposalEmailInput,
} from "@/schemas/crm-proposal-communications";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { renderProposalPdfBuffer } from "@/server/crm/proposal-pdf";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { createCrmActivityInternal } from "@/server/dal/crm-activities";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import {
  getCrmOpportunityByIdInternal,
  updateCrmOpportunityVersionedInternal,
} from "@/server/dal/crm-opportunities";
import { listCrmPipelineStagesInternal } from "@/server/dal/crm-pipeline-stages";
import { insertCrmProposalCommunicationInternal } from "@/server/dal/crm-proposal-communications";
import { listCrmProposalItemsInternal } from "@/server/dal/crm-proposal-items";
import {
  getCrmProposalByIdInternal,
  supersedePreviousProposalsInternal,
  updateCrmProposalInternal,
} from "@/server/dal/crm-proposals";
import { getUserById } from "@/server/dal/users";
import { db, type DbTransaction } from "@/server/db";
import { companies } from "@/server/db/schema";
import {
  getMailTransportStatus,
  sendTransactionalEmail,
  type EmailAttachment,
} from "@/server/email/smtp-sender";
import { can } from "@/server/policies";

/**
 * Se configurado na empresa (`autoMoveStageOnProposalSent`), avança a oportunidade aberta
 * para a etapa de Proposta/Orçamento caso ainda esteja em uma etapa anterior do mesmo funil.
 */
export async function maybeAdvanceOpportunityOnProposalSentInternal(
  companyId: string,
  opportunityId: string,
  actorUserId: string | null,
  actorLabel: string | null,
  tx: DbTransaction,
): Promise<boolean> {
  const opp = await getCrmOpportunityByIdInternal(companyId, opportunityId, tx);
  if (!opp || opp.status !== "open") return false;

  const stages = await listCrmPipelineStagesInternal(companyId, opp.pipelineId, tx);
  const currentStage = stages.find((s) => s.id === opp.stageId);
  const proposalStage = stages.find(
    (s) =>
      s.kind === "open" &&
      (s.name.toLowerCase().includes("proposta") || s.name.toLowerCase().includes("orçamento") || s.name.toLowerCase().includes("orcamento")),
  );

  if (!proposalStage || !currentStage || currentStage.position >= proposalStage.position) {
    return false;
  }

  const now = new Date();
  const moved = await updateCrmOpportunityVersionedInternal(
    companyId,
    opp.id,
    opp.version,
    {
      stageId: proposalStage.id,
      stageEnteredAt: now,
      isInboxLead: false,
    },
    tx,
  );
  if (!moved) return false;

  await appendCrmEventInternal(
    companyId,
    {
      accountId: opp.accountId,
      opportunityId: opp.id,
      actorUserId,
      actorLabel,
      eventType: "stage_moved",
      summary: `Avançou automaticamente para "${proposalStage.name}" após envio da proposta.`,
      metadata: { fromStageId: currentStage.id, toStageId: proposalStage.id, automatic: true },
    },
    tx,
  );
  return true;
}

export async function sendProposalEmailService(
  ctx: CompanyContext,
  input: SendCrmProposalEmailInput,
  actorInfo?: { name?: string | null; email?: string | null },
): Promise<
  | {
      success: true;
      provider: "smtp" | "webhook";
      recipients: string[];
      publicUrl: string;
      stageAutoMoved: boolean;
    }
  | { success: false; error: string }
> {
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  const transport = getMailTransportStatus();
  if (!transport.configured) {
    return {
      success: false,
      error:
        "Envio de e-mail não configurado no servidor (SMTP). Configure o SMTP nas variáveis de ambiente ou utilize o envio por Link Interativo / WhatsApp.",
    };
  }

  const proposal = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId);
  if (!proposal) {
    return { success: false, error: "Proposta / orçamento não encontrado." };
  }
  if (proposal.status === "superseded") {
    return {
      success: false,
      error: "Esta versão foi substituída por uma revisão mais recente. Envie a versão ativa.",
    };
  }

  const opp = await getCrmOpportunityByIdInternal(ctx.companyId, proposal.opportunityId);
  if (!opp) {
    return { success: false, error: "Negociação vinculada não encontrada." };
  }
  if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
    return { success: false, error: "Sem permissão para enviar propostas desta negociação." };
  }

  const [account, items, company] = await Promise.all([
    getCrmAccountByIdInternal(ctx.companyId, opp.accountId),
    listCrmProposalItemsInternal(ctx.companyId, proposal.id),
    db.query.companies.findFirst({
      where: eq(companies.id, ctx.companyId),
      columns: {
        name: true,
        legalName: true,
        document: true,
        email: true,
        phone: true,
        logoUrl: true,
      },
    }),
  ]);

  if (!account || !company) {
    return { success: false, error: "Dados da empresa ou conta não encontrados." };
  }

  const publicUrl = buildPublicProposalUrl(proposal.publicToken);
  const customerName = account.tradeName || account.name;
  const sellerName = actorInfo?.name?.trim() || company.name;

  const rendered = renderProposalCustomerEmail({
    companyName: company.name,
    companyLegalName: company.legalName,
    companyPhone: company.phone,
    companyEmail: company.email,
    companyLogoUrl: company.logoUrl,
    customerName,
    sellerName,
    proposalCode: proposal.code,
    proposalTitle: proposal.title,
    validUntil: proposal.validUntil,
    totalOneTimeAmount: Number(proposal.totalOneTimeAmount),
    totalMrrAmount: Number(proposal.totalMrrAmount),
    paymentMethod: proposal.paymentMethod,
    installmentsCount: proposal.installmentsCount,
    subject: input.subject,
    message: input.message,
    publicUrl,
    includePdfAttachment: input.includePdfAttachment,
  });

  const attachments: EmailAttachment[] = [];
  if (input.includePdfAttachment) {
    const pdfBuffer = await renderProposalPdfBuffer({
      proposal,
      items,
      isExpired: false,
      company,
      customer: { name: account.name, tradeName: account.tradeName },
      opportunityTitle: opp.title,
      seller: { name: sellerName, email: actorInfo?.email ?? company.email ?? null },
    });
    attachments.push({
      filename: `${proposal.code}.pdf`,
      content: pdfBuffer,
      contentType: "application/pdf",
    });
  }

  const recipientLabel = input.recipients.join(", ");
  const actorLabel = actorInfo?.name || actorInfo?.email || null;

  try {
    const mailResult = await sendTransactionalEmail({
      to: input.recipients,
      replyTo: actorInfo?.email?.trim() || company.email?.trim() || undefined,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      attachments: attachments.length > 0 ? attachments : undefined,
    });

    const stageAutoMoved = await db.transaction(async (tx) => {
      await insertCrmProposalCommunicationInternal(
        ctx.companyId,
        {
          proposalId: proposal.id,
          opportunityId: opp.id,
          channel: "email",
          recipient: recipientLabel,
          subject: rendered.subject,
          messagePreview: input.message.slice(0, 600),
          includePdfAttachment: input.includePdfAttachment,
          status: "sent",
          providerMessageId: mailResult.messageId ?? null,
          sentByUserId: ctx.userId,
        },
        tx,
      );

      if (proposal.status === "draft") {
        await updateCrmProposalInternal(
          ctx.companyId,
          proposal.id,
          { status: "sent", sentAt: new Date() },
          tx,
        );
        await supersedePreviousProposalsInternal(ctx.companyId, opp.id, proposal.id, tx);
      } else if (!proposal.sentAt) {
        await updateCrmProposalInternal(ctx.companyId, proposal.id, { sentAt: new Date() }, tx);
      }

      await appendCrmEventInternal(
        ctx.companyId,
        {
          accountId: account.id,
          opportunityId: opp.id,
          actorUserId: ctx.userId,
          actorLabel,
          eventType: "proposal_sent",
          summary: `Proposta ${proposal.code} enviada por e-mail para ${recipientLabel}${
            input.includePdfAttachment ? " (com PDF anexo)" : " (Link Interativo)"
          }.`,
          metadata: {
            proposalId: proposal.id,
            channel: "email",
            recipients: input.recipients,
            includePdfAttachment: input.includePdfAttachment,
          },
        },
        tx,
      );

      if (input.scheduleFollowUpDays && input.scheduleFollowUpDays > 0) {
        const dueAt = new Date(Date.now() + input.scheduleFollowUpDays * 86_400_000);
        dueAt.setHours(10, 0, 0, 0);
        await createCrmActivityInternal(
          ctx.companyId,
          {
            accountId: account.id,
            opportunityId: opp.id,
            ownerUserId: opp.ownerUserId ?? ctx.userId,
            type: "whatsapp",
            status: "pending",
            title: `Follow-up da proposta ${proposal.code}`,
            dueAt,
            notes: `Retornar com ${customerName} sobre o orçamento enviado por e-mail.`,
            createdByUserId: ctx.userId,
          },
          tx,
        );
      }

      if (bundle.settings.autoMoveStageOnProposalSent) {
        return maybeAdvanceOpportunityOnProposalSentInternal(
          ctx.companyId,
          opp.id,
          ctx.userId,
          actorLabel,
          tx,
        );
      }
      return false;
    });

    return {
      success: true,
      provider: mailResult.provider,
      recipients: input.recipients,
      publicUrl,
      stageAutoMoved,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    await insertCrmProposalCommunicationInternal(ctx.companyId, {
      proposalId: proposal.id,
      opportunityId: opp.id,
      channel: "email",
      recipient: recipientLabel,
      subject: rendered.subject,
      messagePreview: input.message.slice(0, 600),
      includePdfAttachment: input.includePdfAttachment,
      status: "failed",
      errorMessage: detail.slice(0, 500),
      sentByUserId: ctx.userId,
    });
    return {
      success: false,
      error: `Não foi possível enviar o e-mail: ${detail}`,
    };
  }
}

export async function logProposalWhatsappSendService(
  ctx: CompanyContext,
  input: LogCrmProposalWhatsappSendInput,
  actorLabel?: string | null,
): Promise<{ success: true; stageAutoMoved: boolean } | { success: false; error: string }> {
  if (!can(ctx, "crm:proposals:manage")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  return db.transaction(async (tx) => {
    const proposal = await getCrmProposalByIdInternal(ctx.companyId, input.proposalId, tx);
    if (!proposal) {
      return { success: false, error: "Proposta / orçamento não encontrado." };
    }
    if (proposal.status === "superseded") {
      return { success: false, error: "Esta versão foi substituída por uma revisão mais recente." };
    }
    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, proposal.opportunityId, tx);
    if (!opp || !canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return { success: false, error: "Sem permissão para registrar envio nesta negociação." };
    }

    await insertCrmProposalCommunicationInternal(
      ctx.companyId,
      {
        proposalId: proposal.id,
        opportunityId: opp.id,
        channel: "whatsapp_link",
        recipient: input.recipient,
        messagePreview: input.messagePreview?.slice(0, 600) ?? null,
        includePdfAttachment: false,
        status: "sent",
        sentByUserId: ctx.userId,
      },
      tx,
    );

    if (proposal.status === "draft") {
      await updateCrmProposalInternal(
        ctx.companyId,
        proposal.id,
        { status: "sent", sentAt: new Date() },
        tx,
      );
      await supersedePreviousProposalsInternal(ctx.companyId, opp.id, proposal.id, tx);
    } else if (!proposal.sentAt) {
      await updateCrmProposalInternal(ctx.companyId, proposal.id, { sentAt: new Date() }, tx);
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: opp.accountId,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "proposal_sent",
        summary: `Proposta ${proposal.code} compartilhada via WhatsApp com ${input.recipient}.`,
        metadata: { proposalId: proposal.id, channel: "whatsapp_link", recipient: input.recipient },
      },
      tx,
    );

    if (input.scheduleFollowUpDays && input.scheduleFollowUpDays > 0) {
      const dueAt = new Date(Date.now() + input.scheduleFollowUpDays * 86_400_000);
      dueAt.setHours(10, 0, 0, 0);
      await createCrmActivityInternal(
        ctx.companyId,
        {
          accountId: opp.accountId,
          opportunityId: opp.id,
          ownerUserId: opp.ownerUserId ?? ctx.userId,
          type: "whatsapp",
          status: "pending",
          title: `Follow-up da proposta ${proposal.code}`,
          dueAt,
          notes: `Retornar com ${input.recipient} sobre o orçamento enviado por WhatsApp.`,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    }

    const stageAutoMoved = bundle.settings.autoMoveStageOnProposalSent
      ? await maybeAdvanceOpportunityOnProposalSentInternal(
          ctx.companyId,
          opp.id,
          ctx.userId,
          actorLabel ?? null,
          tx,
        )
      : false;

    return { success: true, stageAutoMoved };
  });
}

/**
 * Notifica o vendedor responsável (ou criador da proposta) por e-mail quando o cliente
 * visualiza pela 1ª vez, aprova ou pede ajuste no portal público.
 * Nunca propaga exceção para não quebrar a experiência pública do cliente.
 */
export async function notifyProposalOwnerEventInternal(params: {
  companyId: string;
  eventKind: "viewed" | "accepted" | "rejected";
  proposal: {
    id: string;
    code: string;
    title: string;
    totalOneTimeAmount: string;
    totalMrrAmount: string;
    createdByUserId: string | null;
  };
  opportunity: {
    id: string;
    ownerUserId: string | null;
  };
  customerName: string;
  acceptedByName?: string | null;
  acceptedByDocument?: string | null;
  rejectionReason?: string | null;
}): Promise<void> {
  try {
    const transport = getMailTransportStatus();
    if (!transport.configured) return;

    const bundle = await assertCrmEnabledForCompany(params.companyId);
    if (!bundle.settings.notifyOwnerOnProposalEvents) return;

    const targetUserId = params.opportunity.ownerUserId ?? params.proposal.createdByUserId;
    const [ownerUser, company] = await Promise.all([
      targetUserId ? getUserById(targetUserId) : Promise.resolve(undefined),
      db.query.companies.findFirst({
        where: eq(companies.id, params.companyId),
        columns: { name: true, email: true },
      }),
    ]);

    const recipientEmail = ownerUser?.email?.trim() || company?.email?.trim();
    if (!recipientEmail || !company) return;

    const baseUrl = resolvePublicAppBaseUrl();
    const rendered = renderProposalOwnerNotificationEmail({
      eventKind: params.eventKind,
      companyName: company.name,
      customerName: params.customerName,
      proposalCode: params.proposal.code,
      proposalTitle: params.proposal.title,
      opportunityUrl: `${baseUrl}/crm/opportunities/${params.opportunity.id}`,
      proposalUrl: `${baseUrl}/crm/proposals/${params.proposal.id}`,
      acceptedByName: params.acceptedByName,
      acceptedByDocument: params.acceptedByDocument,
      rejectionReason: params.rejectionReason,
      totalOneTimeAmount: Number(params.proposal.totalOneTimeAmount),
      totalMrrAmount: Number(params.proposal.totalMrrAmount),
    });

    await sendTransactionalEmail({
      to: recipientEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  } catch (err) {
    console.warn("[crm:proposal-notification] Falha ao enviar notificação ao consultor:", err);
  }
}
