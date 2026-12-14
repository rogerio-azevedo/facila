import "server-only";

import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";

import {
  buildPublicSigningUrl,
  buildWhatsappSigningMessage,
  renderContractInviteEmail,
} from "@/lib/contract-document-email";
import { resolveTiptapDocWithContext } from "@/lib/contract-variables";
import {
  CONTRACT_SIGNER_ROLE_LABELS,
  type ContractDocumentSignerInput,
} from "@/schemas/contract-document-signers";
import type {
  CreateContractDocumentInput,
  UpdateContractDocumentDraftInput,
} from "@/schemas/contract-documents";
import { buildContractRenderContext } from "@/server/contracts/context-builder";
import { renderContractContentPdfBuffer } from "@/server/contracts/document-pdf";
import { getClientByIdInternal } from "@/server/dal/clients";
import {
  allocateNextContractDocumentNumberInternal,
  getOrCreateCompanyContractSettingsInternal,
} from "@/server/dal/company-contract-settings";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { insertContractDocumentCommunicationInternal } from "@/server/dal/contract-document-communications";
import { appendContractDocumentEventInternal } from "@/server/dal/contract-document-events";
import {
  createContractDocumentSignerInternal,
  deleteContractDocumentSignerInternal,
  getSignerByIdInternal,
  listSignersByDocumentIdInternal,
  updateContractDocumentSignerInternal,
  type ContractDocumentSignerRecord,
} from "@/server/dal/contract-document-signers";
import {
  createContractDocumentInternal,
  getContractDocumentByIdInternal,
  updateContractDocumentInternal,
  type ContractDocumentRecord,
} from "@/server/dal/contract-documents";
import { getContractTemplateByIdInternal } from "@/server/dal/contract-templates";
import {
  getContractByIdInternal,
  updateContractDocumentLinkInternal,
} from "@/server/dal/contracts";
import { db } from "@/server/db";
import { companies, crmAccounts, crmContacts } from "@/server/db/schema";
import { getMailTransportStatus, sendTransactionalEmail } from "@/server/email/smtp-sender";
import { can } from "@/server/policies";
import {
  buildContractDocumentPdfKey,
  MAX_EXTERNAL_PDF_BYTES,
  uploadContractDocumentBuffer,
} from "@/server/storage/r2-contract-documents";

const VERIFICATION_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateVerificationCode(): string {
  const bytes = crypto.randomBytes(12);
  let chars = "";
  for (let i = 0; i < 12; i += 1) {
    chars += VERIFICATION_ALPHABET[bytes[i]! % VERIFICATION_ALPHABET.length];
  }
  return `FCL-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

export function generateSignerPublicToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function formatContractDocumentCode(prefix: string, num: number): string {
  const year = new Date().getFullYear();
  return `${prefix.toUpperCase()}-${year}-${String(num).padStart(4, "0")}`;
}

export function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

export async function createContractDocumentService(
  ctx: CompanyContext,
  input: CreateContractDocumentInput,
  actorLabel?: string | null,
): Promise<
  | { success: true; document: ContractDocumentRecord; signers: ContractDocumentSignerRecord[] }
  | { success: false; error: string }
> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const settings = await getOrCreateCompanyContractSettingsInternal(ctx.companyId, tx);
    const { documentNumber, codePrefix } = await allocateNextContractDocumentNumberInternal(
      ctx.companyId,
      tx,
    );
    const code = formatContractDocumentCode(codePrefix, documentNumber);
    const verificationCode = generateVerificationCode();

    const contractRow = input.contractId
      ? await getContractByIdInternal(input.contractId, ctx.companyId, tx)
      : null;

    const effectiveClientId = input.clientId ?? contractRow?.clientId ?? null;
    const clientRow = effectiveClientId
      ? await getClientByIdInternal(ctx.companyId, effectiveClientId, tx)
      : null;

    const templateRow =
      input.sourceMode === "template" && input.templateId
        ? await getContractTemplateByIdInternal(ctx.companyId, input.templateId, tx)
        : null;

    if (input.sourceMode === "template" && input.templateId && !templateRow) {
      return { success: false, error: "Modelo de contrato não encontrado." };
    }

    const editorContentJson =
      input.sourceMode === "template"
        ? (input.editorContentJson ??
          templateRow?.contentJson ?? {
            type: "doc",
            content: [
              {
                type: "heading",
                attrs: { level: 1, textAlign: "center" },
                content: [{ type: "text", text: input.title }],
              },
              {
                type: "paragraph",
                content: [{ type: "text", text: "Digite aqui as cláusulas do documento..." }],
              },
            ],
          })
        : null;

    const pageSettingsJson = input.pageSettingsJson ?? templateRow?.pageSettingsJson ?? {};

    // Preenche valores default de campos personalizados
    const mergedCustomFields: Record<string, string> = {};
    for (const def of templateRow?.customFieldsSchema ?? []) {
      if (def.defaultValue) {
        mergedCustomFields[def.key] = def.defaultValue;
      }
    }
    for (const [k, v] of Object.entries(input.customFieldValuesJson ?? {})) {
      mergedCustomFields[k] = v;
    }

    const expiresAt = new Date(
      Date.now() + (input.expirationDays ?? settings.defaultExpirationDays ?? 30) * 86_400_000,
    );

    const created = await createContractDocumentInternal(
      ctx.companyId,
      {
        documentNumber,
        code,
        title: input.title,
        kind: input.kind,
        sourceMode: input.sourceMode,
        status: "draft",
        contractId: contractRow?.id ?? null,
        clientId: clientRow?.id ?? null,
        templateId: templateRow?.id ?? null,
        templateVersion: templateRow?.version ?? null,
        proposalId: input.proposalId ?? null,
        salesOrderId: input.salesOrderId ?? null,
        serviceOrderId: input.serviceOrderId ?? null,
        readjustmentId: input.readjustmentId ?? null,
        parentDocumentId: input.parentDocumentId ?? null,
        signingOrderMode: input.signingOrderMode,
        signatureLevel: input.signatureLevel,
        autoActivateContractOnSign:
          input.autoActivateContractOnSign ?? settings.autoActivateContractOnSign,
        editorContentJson,
        customFieldValuesJson: mergedCustomFields,
        pageSettingsJson,
        verificationCode,
        expiresAt,
        notes: input.notes ?? null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    // Auto-popula signatários iniciais (Contratada + Contratante) se disponíveis
    const createdSigners: ContractDocumentSignerRecord[] = [];
    const companyRow = await tx.query.companies.findFirst({
      where: eq(companies.id, ctx.companyId),
    });

    if (settings.legalRepName && settings.legalRepEmail) {
      createdSigners.push(
        await createContractDocumentSignerInternal(
          ctx.companyId,
          {
            documentId: created.id,
            role: "contractor",
            roleLabel: settings.legalRepRole || "Contratada",
            name: settings.legalRepName,
            email: settings.legalRepEmail,
            documentCpf: settings.legalRepCpf,
            companyName: companyRow?.legalName || companyRow?.name || null,
            signOrder: 1,
            publicToken: generateSignerPublicToken(),
          },
          tx,
        ),
      );
    }

    if (clientRow) {
      const crmAcc = await tx.query.crmAccounts.findFirst({
        where: and(
          eq(crmAccounts.companyId, ctx.companyId),
          eq(crmAccounts.clientId, clientRow.id),
          isNull(crmAccounts.archivedAt),
        ),
      });
      const primaryContact = crmAcc
        ? await tx.query.crmContacts.findFirst({
            where: and(
              eq(crmContacts.companyId, ctx.companyId),
              eq(crmContacts.accountId, crmAcc.id),
              isNull(crmContacts.archivedAt),
            ),
            orderBy: [desc(crmContacts.isPrimary)],
          })
        : undefined;

      const signerEmail = primaryContact?.email?.trim() || clientRow.email?.trim() || clientRow.financialEmail?.trim();
      if (signerEmail) {
        createdSigners.push(
          await createContractDocumentSignerInternal(
            ctx.companyId,
            {
              documentId: created.id,
              role: "client",
              roleLabel: primaryContact?.roleTitle || "Contratante",
              name: primaryContact?.name || clientRow.name,
              email: signerEmail.toLowerCase(),
              phoneWhatsapp: primaryContact?.phone || clientRow.phone || null,
              documentCpf: clientRow.personType === "individual" ? clientRow.document : null,
              companyName:
                clientRow.personType === "organization"
                  ? clientRow.legalName || clientRow.name
                  : null,
              signOrder: createdSigners.length + 1,
              publicToken: generateSignerPublicToken(),
            },
            tx,
          ),
        );
      }
    }

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: created.id,
        eventType: "created",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `Documento ${created.code} criado (${
          created.sourceMode === "external_pdf"
            ? "PDF externo para assinatura"
            : templateRow
              ? `modelo "${templateRow.name}" v${templateRow.version}`
              : "editor livre"
        }).`,
        metadataJson: {
          sourceMode: created.sourceMode,
          templateId: created.templateId,
          contractId: created.contractId,
          clientId: created.clientId,
        },
      },
      tx,
    );

    return { success: true, document: created, signers: createdSigners };
  });
}

export async function updateContractDocumentDraftService(
  ctx: CompanyContext,
  documentId: string,
  input: UpdateContractDocumentDraftInput,
  actorLabel?: string | null,
): Promise<{ success: true; document: ContractDocumentRecord } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const doc = await getContractDocumentByIdInternal(ctx.companyId, documentId, tx);
    if (!doc) {
      return { success: false, error: "Documento não encontrado." };
    }
    if (doc.status !== "draft" && doc.status !== "in_review") {
      return {
        success: false,
        error:
          "Este documento já foi congelado/enviado para assinatura e não pode mais ser editado. Cancele-o e crie uma nova revisão se precisar alterar o conteúdo.",
      };
    }

    const updated = await updateContractDocumentInternal(
      ctx.companyId,
      doc.id,
      {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.signingOrderMode !== undefined ? { signingOrderMode: input.signingOrderMode } : {}),
        ...(input.autoActivateContractOnSign !== undefined
          ? { autoActivateContractOnSign: input.autoActivateContractOnSign }
          : {}),
        ...(input.editorContentJson !== undefined
          ? { editorContentJson: input.editorContentJson }
          : {}),
        ...(input.customFieldValuesJson !== undefined
          ? { customFieldValuesJson: input.customFieldValuesJson }
          : {}),
        ...(input.pageSettingsJson !== undefined ? { pageSettingsJson: input.pageSettingsJson } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      tx,
    );

    if (!updated) {
      return { success: false, error: "Falha ao atualizar rascunho." };
    }

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        eventType: "edited",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `Rascunho ${doc.code} atualizado.`,
      },
      tx,
    );

    return { success: true, document: updated };
  });
}

export async function attachExternalPdfToDocumentService(
  ctx: CompanyContext,
  params: {
    documentId: string;
    fileName: string;
    pdfBuffer: Buffer;
  },
  actorLabel?: string | null,
): Promise<{ success: true; document: ContractDocumentRecord } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  if (params.pdfBuffer.length === 0) {
    return { success: false, error: "Arquivo PDF vazio." };
  }
  if (params.pdfBuffer.length > MAX_EXTERNAL_PDF_BYTES) {
    return { success: false, error: "O PDF deve ter no máximo 20 MB." };
  }
  if (params.pdfBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return { success: false, error: "Arquivo inválido. Envie um documento PDF válido." };
  }

  const doc = await getContractDocumentByIdInternal(ctx.companyId, params.documentId);
  if (!doc) {
    return { success: false, error: "Documento não encontrado." };
  }
  if (doc.status !== "draft" && doc.status !== "in_review") {
    return {
      success: false,
      error: "Não é possível substituir o PDF após o envio para assinatura.",
    };
  }

  const sha256 = sha256Buffer(params.pdfBuffer);
  const key = buildContractDocumentPdfKey(ctx.companyId, doc.id, "original");
  await uploadContractDocumentBuffer({
    key,
    buffer: params.pdfBuffer,
    contentType: "application/pdf",
  });

  const updated = await db.transaction(async (tx) => {
    const row = await updateContractDocumentInternal(
      ctx.companyId,
      doc.id,
      {
        originalFileKey: key,
        originalFileName: params.fileName.slice(0, 200),
        originalFileSize: params.pdfBuffer.length,
        originalSha256: sha256,
      },
      tx,
    );

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        eventType: "external_pdf_uploaded",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `PDF externo "${params.fileName}" anexado para assinatura (SHA-256: ${sha256.slice(0, 12)}...).`,
        metadataJson: {
          fileName: params.fileName,
          fileSize: params.pdfBuffer.length,
          sha256,
        },
      },
      tx,
    );

    return row;
  });

  if (!updated) return { success: false, error: "Falha ao registrar PDF." };
  return { success: true, document: updated };
}

export async function addSignerToDocumentService(
  ctx: CompanyContext,
  documentId: string,
  input: ContractDocumentSignerInput,
): Promise<{ success: true; signer: ContractDocumentSignerRecord } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  const doc = await getContractDocumentByIdInternal(ctx.companyId, documentId);
  if (!doc) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "draft" && doc.status !== "in_review") {
    return {
      success: false,
      error: "Não é possível adicionar signatários depois que o documento foi enviado para assinatura.",
    };
  }

  const signer = await createContractDocumentSignerInternal(ctx.companyId, {
    documentId: doc.id,
    role: input.role,
    roleLabel: input.roleLabel,
    name: input.name,
    email: input.email,
    phoneWhatsapp: input.phoneWhatsapp,
    documentCpf: input.documentCpf,
    companyName: input.companyName,
    signOrder: input.signOrder,
    authMethod: input.authMethod,
    publicToken: generateSignerPublicToken(),
  });

  return { success: true, signer };
}

export async function removeSignerFromDocumentService(
  ctx: CompanyContext,
  documentId: string,
  signerId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  const doc = await getContractDocumentByIdInternal(ctx.companyId, documentId);
  if (!doc) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "draft" && doc.status !== "in_review") {
    return {
      success: false,
      error: "Não é possível remover signatários após o envio para assinatura.",
    };
  }

  await deleteContractDocumentSignerInternal(ctx.companyId, signerId);
  return { success: true };
}

/**
 * Congela o documento (resolve variáveis, gera PDF final imutável no R2 e calcula SHA-256),
 * muda o envelope para `pending_signature` e dispara convites por e-mail aos signatários elegíveis.
 */
export async function sendDocumentForSignatureService(
  ctx: CompanyContext,
  params: { documentId: string; sendEmails?: boolean },
  actorLabel?: string | null,
): Promise<
  | {
      success: true;
      document: ContractDocumentRecord;
      invitedCount: number;
      emailsSent: number;
      emailWarning?: string;
    }
  | { success: false; error: string }
> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  const doc = await getContractDocumentByIdInternal(ctx.companyId, params.documentId);
  if (!doc) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "draft" && doc.status !== "in_review") {
    return { success: false, error: "Este documento já foi enviado ou finalizado." };
  }

  const signers = await listSignersByDocumentIdInternal(ctx.companyId, doc.id);
  if (signers.length === 0) {
    return {
      success: false,
      error: "Adicione pelo menos um signatário antes de enviar o documento para assinatura.",
    };
  }

  const company = await db.query.companies.findFirst({
    where: eq(companies.id, ctx.companyId),
  });
  if (!company) return { success: false, error: "Empresa não encontrada." };

  // 1. Congelar PDF original
  let originalFileKey = doc.originalFileKey;
  let originalFileName = doc.originalFileName;
  let originalFileSize = doc.originalFileSize;
  let originalSha256 = doc.originalSha256;
  let renderedContentJson = doc.renderedContentJson;
  let contextSnapshotJson = doc.contextSnapshotJson;

  if (doc.sourceMode === "template") {
    if (!doc.editorContentJson) {
      return { success: false, error: "O documento não possui conteúdo para gerar o PDF." };
    }
    const context = await buildContractRenderContext({
      companyId: ctx.companyId,
      documentCode: doc.code,
      contractId: doc.contractId,
      clientId: doc.clientId,
      proposalId: doc.proposalId,
      salesOrderId: doc.salesOrderId,
      serviceOrderId: doc.serviceOrderId,
      readjustmentId: doc.readjustmentId,
      customFields: doc.customFieldValuesJson,
    });

    renderedContentJson = resolveTiptapDocWithContext(doc.editorContentJson, context);
    contextSnapshotJson = {
      capturedAt: new Date().toISOString(),
      variables: context.variables,
      flags: context.flags,
    };

    const pdfBuffer = await renderContractContentPdfBuffer({
      title: doc.title,
      code: doc.code,
      verificationCode: doc.verificationCode,
      companyName: context.company.legalName || context.company.name,
      companySubtitle: doc.pageSettingsJson?.headerSubtitle || doc.title,
      contentJson: renderedContentJson,
      pageSettings: doc.pageSettingsJson,
      isDraftWatermark: false,
    });

    originalSha256 = sha256Buffer(pdfBuffer);
    originalFileKey = buildContractDocumentPdfKey(ctx.companyId, doc.id, "original");
    originalFileName = `${doc.code}.pdf`;
    originalFileSize = pdfBuffer.length;

    await uploadContractDocumentBuffer({
      key: originalFileKey,
      buffer: pdfBuffer,
      contentType: "application/pdf",
    });
  } else {
    if (!originalFileKey || !originalSha256) {
      return {
        success: false,
        error: "Envie o arquivo PDF externo antes de disparar para assinatura.",
      };
    }
  }

  // 2. Definir signatários que serão convidados imediatamente
  const minOrder = Math.min(...signers.map((s) => s.signOrder));
  const signersToInvite =
    doc.signingOrderMode === "sequential"
      ? signers.filter((s) => s.signOrder === minOrder)
      : signers;

  const now = new Date();
  const updatedDoc = await db.transaction(async (tx) => {
    const updated = await updateContractDocumentInternal(
      ctx.companyId,
      doc.id,
      {
        status: "pending_signature",
        renderedContentJson,
        contextSnapshotJson,
        originalFileKey,
        originalFileName,
        originalFileSize,
        originalSha256,
        sentAt: now,
      },
      tx,
    );

    for (const signer of signersToInvite) {
      await updateContractDocumentSignerInternal(
        ctx.companyId,
        signer.id,
        { status: "invited" },
        tx,
      );
    }

    if (doc.contractId) {
      const contractRow = await getContractByIdInternal(doc.contractId, ctx.companyId, tx);
      if (contractRow && contractRow.status === "draft") {
        await updateContractDocumentLinkInternal(
          ctx.companyId,
          contractRow.id,
          { status: "pending_signature" },
          tx,
        );
      }
    }

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        eventType: "frozen",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `Documento ${doc.code} congelado para assinatura (SHA-256: ${originalSha256!.slice(0, 16)}...).`,
        metadataJson: {
          originalSha256,
          fileSize: originalFileSize,
          signingOrderMode: doc.signingOrderMode,
        },
      },
      tx,
    );

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        eventType: "sent",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `Envelope enviado para assinatura (${signersToInvite.length} de ${signers.length} signatário(s) notificados inicialmente).`,
        metadataJson: {
          invitedSignerIds: signersToInvite.map((s) => s.id),
        },
      },
      tx,
    );

    return updated!;
  });

  // 3. Disparar e-mails de convite (best-effort)
  let emailsSent = 0;
  let emailWarning: string | undefined;
  const shouldEmail = params.sendEmails !== false;
  const transport = getMailTransportStatus();

  if (shouldEmail && !transport.configured) {
    emailWarning =
      "SMTP não configurado no ambiente. O documento foi congelado e os links individuais de assinatura e WhatsApp já estão prontos para envio.";
  } else if (shouldEmail) {
    for (const signer of signersToInvite) {
      const signingUrl = buildPublicSigningUrl(signer.publicToken);
      const rendered = renderContractInviteEmail({
        company,
        signerName: signer.name,
        roleLabel: signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role],
        documentCode: updatedDoc.code,
        documentTitle: updatedDoc.title,
        signingUrl,
        expiresAt: updatedDoc.expiresAt,
      });

      try {
        const res = await sendTransactionalEmail({
          to: signer.email,
          replyTo: company.email?.trim() || undefined,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
        emailsSent += 1;
        await insertContractDocumentCommunicationInternal(ctx.companyId, {
          documentId: updatedDoc.id,
          signerId: signer.id,
          channel: "email",
          kind: "invite",
          recipient: signer.email,
          subject: rendered.subject,
          status: "sent",
          providerMessageId: res.messageId ?? null,
          sentByUserId: ctx.userId,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        emailWarning = `Alguns e-mails falharam (${msg.slice(0, 120)}). Você pode reenviar ou copiar o link/WhatsApp.`;
        await insertContractDocumentCommunicationInternal(ctx.companyId, {
          documentId: updatedDoc.id,
          signerId: signer.id,
          channel: "email",
          kind: "invite",
          recipient: signer.email,
          subject: rendered.subject,
          status: "failed",
          errorMessage: msg.slice(0, 500),
          sentByUserId: ctx.userId,
        });
      }
    }
  }

  return {
    success: true,
    document: updatedDoc,
    invitedCount: signersToInvite.length,
    emailsSent,
    emailWarning,
  };
}

/**
 * Permite que Backoffice OU Vendedor (`contract-documents:follow-up`) cobre a assinatura de um signatário
 * por e-mail ou registre o compartilhamento do link via WhatsApp.
 */
export async function remindContractSignerService(
  ctx: CompanyContext,
  params: {
    documentId: string;
    signerId: string;
    channel: "email" | "whatsapp_link";
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; signingUrl: string; whatsappMessage?: string }
  | { success: false; error: string }
> {
  if (!can(ctx, "contract-documents:manage") && !can(ctx, "contract-documents:follow-up")) {
    throw new ForbiddenError();
  }

  const [doc, signer, company] = await Promise.all([
    getContractDocumentByIdInternal(ctx.companyId, params.documentId),
    getSignerByIdInternal(ctx.companyId, params.signerId),
    db.query.companies.findFirst({ where: eq(companies.id, ctx.companyId) }),
  ]);

  if (!doc || !signer || signer.documentId !== doc.id || !company) {
    return { success: false, error: "Documento ou signatário não encontrado." };
  }
  if (doc.status !== "pending_signature" && doc.status !== "partially_signed") {
    return { success: false, error: "Este documento não está mais aguardando assinatura." };
  }
  if (signer.status === "signed") {
    return { success: false, error: "Este signatário já assinou o documento." };
  }

  const signingUrl = buildPublicSigningUrl(signer.publicToken);

  if (params.channel === "whatsapp_link") {
    const whatsappMessage = buildWhatsappSigningMessage({
      signerName: signer.name,
      companyName: company.name,
      documentCode: doc.code,
      documentTitle: doc.title,
      signingUrl,
      isReminder: true,
    });

    await db.transaction(async (tx) => {
      await insertContractDocumentCommunicationInternal(
        ctx.companyId,
        {
          documentId: doc.id,
          signerId: signer.id,
          channel: "whatsapp_link",
          kind: "reminder",
          recipient: signer.phoneWhatsapp || signer.name,
          messagePreview: whatsappMessage.slice(0, 600),
          status: "sent",
          sentByUserId: ctx.userId,
        },
        tx,
      );
      await appendContractDocumentEventInternal(
        ctx.companyId,
        {
          documentId: doc.id,
          signerId: signer.id,
          eventType: "whatsapp_shared",
          actorType: "internal_user",
          actorUserId: ctx.userId,
          actorLabel: actorLabel ?? "Equipe",
          summary: `Link de assinatura compartilhado via WhatsApp com ${signer.name}.`,
        },
        tx,
      );
    });

    return { success: true, signingUrl, whatsappMessage };
  }

  const transport = getMailTransportStatus();
  if (!transport.configured) {
    return {
      success: false,
      error: "SMTP não configurado no servidor. Utilize o botão WhatsApp ou Copiar Link.",
    };
  }

  const rendered = renderContractInviteEmail({
    company,
    signerName: signer.name,
    roleLabel: signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role],
    documentCode: doc.code,
    documentTitle: doc.title,
    signingUrl,
    expiresAt: doc.expiresAt,
    isReminder: true,
  });

  try {
    const res = await sendTransactionalEmail({
      to: signer.email,
      replyTo: company.email?.trim() || undefined,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    await db.transaction(async (tx) => {
      await insertContractDocumentCommunicationInternal(
        ctx.companyId,
        {
          documentId: doc.id,
          signerId: signer.id,
          channel: "email",
          kind: "reminder",
          recipient: signer.email,
          subject: rendered.subject,
          status: "sent",
          providerMessageId: res.messageId ?? null,
          sentByUserId: ctx.userId,
        },
        tx,
      );
      await appendContractDocumentEventInternal(
        ctx.companyId,
        {
          documentId: doc.id,
          signerId: signer.id,
          eventType: "reminder_sent",
          actorType: "internal_user",
          actorUserId: ctx.userId,
          actorLabel: actorLabel ?? "Equipe",
          summary: `Lembrete de assinatura enviado por e-mail para ${signer.name} (${signer.email}).`,
        },
        tx,
      );
    });

    return { success: true, signingUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await insertContractDocumentCommunicationInternal(ctx.companyId, {
      documentId: doc.id,
      signerId: signer.id,
      channel: "email",
      kind: "reminder",
      recipient: signer.email,
      subject: rendered.subject,
      status: "failed",
      errorMessage: msg.slice(0, 500),
      sentByUserId: ctx.userId,
    });
    return { success: false, error: `Falha ao enviar lembrete por e-mail: ${msg}` };
  }
}

export async function cancelContractDocumentService(
  ctx: CompanyContext,
  params: { documentId: string; reason: string },
  actorLabel?: string | null,
): Promise<{ success: true } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  return db.transaction(async (tx) => {
    const doc = await getContractDocumentByIdInternal(ctx.companyId, params.documentId, tx);
    if (!doc) return { success: false, error: "Documento não encontrado." };
    if (doc.status === "signed") {
      return {
        success: false,
        error: "Um documento já assinado por todas as partes não pode ser cancelado. Emita um Termo de Distrato.",
      };
    }
    if (doc.status === "canceled") {
      return { success: true };
    }

    await updateContractDocumentInternal(
      ctx.companyId,
      doc.id,
      {
        status: "canceled",
        canceledAt: new Date(),
        cancelReason: params.reason,
      },
      tx,
    );

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        eventType: "canceled",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? "Usuário",
        summary: `Envelope ${doc.code} cancelado. Motivo: ${params.reason}`,
        metadataJson: { reason: params.reason },
      },
      tx,
    );

    return { success: true };
  });
}
