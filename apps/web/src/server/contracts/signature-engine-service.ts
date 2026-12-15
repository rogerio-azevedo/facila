import "server-only";

import crypto from "node:crypto";
import { eq } from "drizzle-orm";

import {
  buildPublicSigningUrl,
  buildPublicVerificationUrl,
  renderContractCompletedEmail,
  renderContractInviteEmail,
  renderContractOtpEmail,
} from "@/lib/contract-document-email";
import {
  maskCpfForPublic,
  maskEmailForPublic,
  renderTiptapDocToSafeHtml,
} from "@/lib/contract-variables";
import {
  CONTRACT_SIGNER_ROLE_LABELS,
  type ContractorOneClickSignInput,
  type PublicSignDocumentInput,
} from "@/schemas/contract-document-signers";
import {
  mergePdfWithSignatureCertificate,
  renderSignatureCertificatePdfBuffer,
  type SignatureCertificateSigner,
} from "@/server/contracts/document-pdf";
import { sha256Buffer } from "@/server/contracts/documents-service";
import { getActiveSignatureProvider } from "@/server/contracts/signature-provider";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import { insertContractDocumentCommunicationInternal } from "@/server/dal/contract-document-communications";
import {
  appendContractDocumentEventInternal,
  computeContractEventHash,
  listContractDocumentEventsInternal,
} from "@/server/dal/contract-document-events";
import {
  getSignerByIdInternal,
  getSignerByPublicTokenInternal,
  listSignersByDocumentIdInternal,
  recordSignerViewInternal,
  updateContractDocumentSignerInternal,
  type ContractDocumentSignerRecord,
} from "@/server/dal/contract-document-signers";
import {
  getContractDocumentByIdInternal,
  getContractDocumentByVerificationCodeInternal,
  updateContractDocumentInternal,
  type ContractDocumentRecord,
} from "@/server/dal/contract-documents";
import {
  getContractByIdInternal,
  updateContractDocumentLinkInternal,
} from "@/server/dal/contracts";
import { db } from "@/server/db";
import { companies } from "@/server/db/schema";
import { getMailTransportStatus, sendTransactionalEmail } from "@/server/email/smtp-sender";
import { can } from "@/server/policies";
import {
  buildContractDocumentPdfKey,
  buildContractKycEncryptedKey,
  buildContractSignatureImageKey,
  downloadContractDocumentBuffer,
  uploadContractDocumentBuffer,
  uploadEncryptedContractKycImage,
} from "@/server/storage/r2-contract-documents";

export const LEGAL_CONSENT_VERSION = "2026-01-MP2200-LEI14063-CPC784";
const OTP_TTL_MINUTES = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_SECONDS = 45;
const OTP_VERIFIED_WINDOW_MINUTES = 30;

function hashOtpCode(salt: string, code: string): string {
  return crypto.createHash("sha256").update(`${salt}:${code}`, "utf8").digest("hex");
}

function isSignerTurnReady(
  doc: ContractDocumentRecord,
  target: ContractDocumentSignerRecord,
  allSigners: ContractDocumentSignerRecord[],
): boolean {
  if (doc.signingOrderMode !== "sequential") return true;
  const earlierUnsigned = allSigners.some(
    (s) => s.signOrder < target.signOrder && s.status !== "signed",
  );
  return !earlierUnsigned;
}

export type PublicSigningSessionData = {
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
  document: {
    id: string;
    code: string;
    title: string;
    kind: ContractDocumentRecord["kind"];
    sourceMode: ContractDocumentRecord["sourceMode"];
    status: ContractDocumentRecord["status"];
    signingOrderMode: string;
    verificationCode: string;
    originalSha256: string | null;
    signedSha256: string | null;
    expiresAt: string | null;
    completedAt: string | null;
    renderedHtml: string | null;
  };
  signer: {
    id: string;
    name: string;
    maskedEmail: string;
    role: ContractDocumentSignerRecord["role"];
    roleLabel: string;
    documentCpf: string | null;
    authMethod: string;
    requiresKyc: boolean;
    status: ContractDocumentSignerRecord["status"];
    signOrder: number;
    otpVerified: boolean;
    signedAt: string | null;
    rejectionReason: string | null;
  };
  otherSigners: Array<{
    name: string;
    roleLabel: string;
    status: ContractDocumentSignerRecord["status"];
    signOrder: number;
    signedAt: string | null;
  }>;
  isExpired: boolean;
  isTurnReady: boolean;
  canSign: boolean;
};

export async function loadPublicSigningSessionByToken(
  publicToken: string,
  options?: { recordView?: boolean; ipAddress?: string | null; userAgent?: string | null },
): Promise<PublicSigningSessionData | null> {
  const signer = await getSignerByPublicTokenInternal(publicToken);
  if (!signer) return null;

  const [doc, company, allSigners] = await Promise.all([
    getContractDocumentByIdInternal(signer.companyId, signer.documentId),
    db.query.companies.findFirst({ where: eq(companies.id, signer.companyId) }),
    listSignersByDocumentIdInternal(signer.companyId, signer.documentId),
  ]);

  if (!doc || !company) return null;

  const isExpired = Boolean(
    doc.expiresAt &&
      doc.expiresAt.getTime() < Date.now() &&
      doc.status !== "signed" &&
      doc.status !== "canceled",
  );

  if (
    options?.recordView &&
    !isExpired &&
    (doc.status === "pending_signature" || doc.status === "partially_signed") &&
    signer.status !== "signed" &&
    signer.status !== "rejected"
  ) {
    const isFirstView = !signer.firstViewedAt;
    await recordSignerViewInternal(signer.companyId, signer.id);
    if (isFirstView) {
      await appendContractDocumentEventInternal(signer.companyId, {
        documentId: doc.id,
        signerId: signer.id,
        eventType: "viewed",
        actorType: "signer",
        actorLabel: signer.name,
        summary: `${signer.name} visualizou o documento ${doc.code} pela primeira vez.`,
        ipAddress: options.ipAddress ?? null,
        userAgent: options.userAgent ?? null,
      });
    }
  }

  const isTurnReady = isSignerTurnReady(doc, signer, allSigners);
  const otpVerified = Boolean(
    signer.otpVerifiedAt &&
      Date.now() - signer.otpVerifiedAt.getTime() <= OTP_VERIFIED_WINDOW_MINUTES * 60_000,
  );
  const canSign =
    !isExpired &&
    isTurnReady &&
    (doc.status === "pending_signature" || doc.status === "partially_signed") &&
    signer.status !== "signed" &&
    signer.status !== "rejected";

  return {
    company: {
      name: company.name,
      legalName: company.legalName,
      document: company.document,
      email: company.email,
      phone: company.phone,
      logoUrl: company.logoUrl,
    },
    document: {
      id: doc.id,
      code: doc.code,
      title: doc.title,
      kind: doc.kind,
      sourceMode: doc.sourceMode,
      status: isExpired ? "expired" : doc.status,
      signingOrderMode: doc.signingOrderMode,
      verificationCode: doc.verificationCode,
      originalSha256: doc.originalSha256,
      signedSha256: doc.signedSha256,
      expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
      completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
      renderedHtml:
        doc.sourceMode === "template" && doc.renderedContentJson
          ? renderTiptapDocToSafeHtml(doc.renderedContentJson)
          : null,
    },
    signer: {
      id: signer.id,
      name: signer.name,
      maskedEmail: maskEmailForPublic(signer.email),
      role: signer.role,
      roleLabel: signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role],
      documentCpf: signer.documentCpf,
      authMethod: signer.authMethod,
      requiresKyc: signer.authMethod === "email_otp_selfie",
      status: signer.status,
      signOrder: signer.signOrder,
      otpVerified,
      signedAt: signer.signedAt ? signer.signedAt.toISOString() : null,
      rejectionReason: signer.rejectionReason,
    },
    otherSigners: allSigners.map((s) => ({
      name: s.name,
      roleLabel: s.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[s.role],
      status: s.status,
      signOrder: s.signOrder,
      signedAt: s.signedAt ? s.signedAt.toISOString() : null,
    })),
    isExpired,
    isTurnReady,
    canSign,
  };
}

export async function requestSignerOtpService(params: {
  publicToken: string;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<
  | { success: true; maskedEmail: string; expiresInMinutes: number; devHintCode?: string }
  | { success: false; error: string }
> {
  const signer = await getSignerByPublicTokenInternal(params.publicToken);
  if (!signer) return { success: false, error: "Link de assinatura inválido." };

  const [doc, company, allSigners] = await Promise.all([
    getContractDocumentByIdInternal(signer.companyId, signer.documentId),
    db.query.companies.findFirst({ where: eq(companies.id, signer.companyId) }),
    listSignersByDocumentIdInternal(signer.companyId, signer.documentId),
  ]);

  if (!doc || !company) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "pending_signature" && doc.status !== "partially_signed") {
    return { success: false, error: "Este documento não está aberto para assinatura." };
  }
  if (doc.expiresAt && doc.expiresAt.getTime() < Date.now()) {
    return { success: false, error: "O prazo para assinar este documento expirou." };
  }
  if (signer.status === "signed") {
    return { success: false, error: "Você já assinou este documento." };
  }
  if (!isSignerTurnReady(doc, signer, allSigners)) {
    return { success: false, error: "Aguarde a conclusão da assinatura do signatário anterior." };
  }

  if (
    signer.otpSentAt &&
    Date.now() - signer.otpSentAt.getTime() < OTP_RESEND_COOLDOWN_SECONDS * 1000
  ) {
    const remaining = Math.ceil(
      (OTP_RESEND_COOLDOWN_SECONDS * 1000 - (Date.now() - signer.otpSentAt.getTime())) / 1000,
    );
    return {
      success: false,
      error: `Aguarde ${remaining} segundos antes de solicitar um novo código.`,
    };
  }

  const otpCode = String(crypto.randomInt(100000, 1000000));
  const otpSalt = crypto.randomBytes(16).toString("hex");
  const otpHash = hashOtpCode(otpSalt, otpCode);
  const now = new Date();
  const otpExpiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60_000);

  const rendered = renderContractOtpEmail({
    company,
    signerName: signer.name,
    documentCode: doc.code,
    documentTitle: doc.title,
    otpCode,
    expiresMinutes: OTP_TTL_MINUTES,
  });

  const transport = getMailTransportStatus();
  let devHintCode: string | undefined;

  if (transport.configured) {
    try {
      const res = await sendTransactionalEmail({
        to: signer.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
      await insertContractDocumentCommunicationInternal(signer.companyId, {
        documentId: doc.id,
        signerId: signer.id,
        channel: "email",
        kind: "otp",
        recipient: signer.email,
        subject: rendered.subject,
        status: "sent",
        providerMessageId: res.messageId ?? null,
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      await insertContractDocumentCommunicationInternal(signer.companyId, {
        documentId: doc.id,
        signerId: signer.id,
        channel: "email",
        kind: "otp",
        recipient: signer.email,
        subject: rendered.subject,
        status: "failed",
        errorMessage: detail.slice(0, 500),
      });
      return {
        success: false,
        error: "Não foi possível enviar o código para o seu e-mail agora. Tente novamente em instantes.",
      };
    }
  } else if (process.env.NODE_ENV !== "production") {
    console.info(`[DEV OTP ASSINATURA] ${doc.code} · ${signer.email} => ${otpCode}`);
    devHintCode = otpCode;
  } else {
    return {
      success: false,
      error: "Serviço de e-mail da empresa indisponível para envio do código de verificação.",
    };
  }

  await db.transaction(async (tx) => {
    await updateContractDocumentSignerInternal(
      signer.companyId,
      signer.id,
      {
        otpHash,
        otpSalt,
        otpExpiresAt,
        otpAttempts: 0,
        otpSentAt: now,
        otpVerifiedAt: null,
      },
      tx,
    );
    await appendContractDocumentEventInternal(
      signer.companyId,
      {
        documentId: doc.id,
        signerId: signer.id,
        eventType: "otp_requested",
        actorType: "signer",
        actorLabel: signer.name,
        summary: `Código de verificação (OTP) enviado para ${maskEmailForPublic(signer.email)}.`,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
      tx,
    );
  });

  return {
    success: true,
    maskedEmail: maskEmailForPublic(signer.email),
    expiresInMinutes: OTP_TTL_MINUTES,
    ...(devHintCode ? { devHintCode } : {}),
  };
}

export async function verifySignerOtpService(params: {
  publicToken: string;
  code: string;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<{ success: true } | { success: false; error: string }> {
  const signer = await getSignerByPublicTokenInternal(params.publicToken);
  if (!signer) return { success: false, error: "Link de assinatura inválido." };

  if (!signer.otpHash || !signer.otpSalt || !signer.otpExpiresAt) {
    return { success: false, error: "Solicite o envio do código de 6 dígitos primeiro." };
  }
  if (signer.otpExpiresAt.getTime() < Date.now()) {
    return { success: false, error: "Código expirado. Solicite um novo código." };
  }
  if (signer.otpAttempts >= OTP_MAX_ATTEMPTS) {
    return {
      success: false,
      error: "Número máximo de tentativas excedido. Solicite um novo código.",
    };
  }

  const candidateHash = hashOtpCode(signer.otpSalt, params.code.trim());
  const expectedBuf = Buffer.from(signer.otpHash, "hex");
  const candidateBuf = Buffer.from(candidateHash, "hex");
  const matches =
    expectedBuf.length === candidateBuf.length &&
    crypto.timingSafeEqual(expectedBuf, candidateBuf);

  if (!matches) {
    const nextAttempts = signer.otpAttempts + 1;
    await db.transaction(async (tx) => {
      await updateContractDocumentSignerInternal(
        signer.companyId,
        signer.id,
        { otpAttempts: nextAttempts },
        tx,
      );
      await appendContractDocumentEventInternal(
        signer.companyId,
        {
          documentId: signer.documentId,
          signerId: signer.id,
          eventType: "otp_failed",
          actorType: "signer",
          actorLabel: signer.name,
          summary: `Tentativa inválida de código OTP (${nextAttempts}/${OTP_MAX_ATTEMPTS}).`,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        },
        tx,
      );
    });
    return {
      success: false,
      error: `Código incorreto. Tentativas restantes: ${Math.max(0, OTP_MAX_ATTEMPTS - nextAttempts)}.`,
    };
  }

  await db.transaction(async (tx) => {
    await updateContractDocumentSignerInternal(
      signer.companyId,
      signer.id,
      {
        status: "otp_verified",
        otpVerifiedAt: new Date(),
        otpHash: null,
        otpSalt: null,
        otpExpiresAt: null,
      },
      tx,
    );
    await appendContractDocumentEventInternal(
      signer.companyId,
      {
        documentId: signer.documentId,
        signerId: signer.id,
        eventType: "otp_verified",
        actorType: "signer",
        actorLabel: signer.name,
        summary: `Identidade de ${signer.name} confirmada via código OTP por e-mail.`,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      },
      tx,
    );
  });

  return { success: true };
}

export async function completeSignerSignatureService(params: {
  input: PublicSignDocumentInput;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<
  | {
      success: true;
      documentCompleted: boolean;
      verificationCode: string;
      signedAtIso: string;
    }
  | { success: false; error: string }
> {
  const signer = await getSignerByPublicTokenInternal(params.input.token);
  if (!signer) return { success: false, error: "Link de assinatura inválido." };

  const [doc, company, allSigners] = await Promise.all([
    getContractDocumentByIdInternal(signer.companyId, signer.documentId),
    db.query.companies.findFirst({ where: eq(companies.id, signer.companyId) }),
    listSignersByDocumentIdInternal(signer.companyId, signer.documentId),
  ]);

  if (!doc || !company) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "pending_signature" && doc.status !== "partially_signed") {
    return { success: false, error: "Este documento não está mais aberto para assinatura." };
  }
  if (doc.expiresAt && doc.expiresAt.getTime() < Date.now()) {
    return { success: false, error: "O prazo para assinatura deste documento expirou." };
  }
  if (signer.status === "signed") {
    return { success: false, error: "Você já concluiu sua assinatura neste documento." };
  }
  if (!isSignerTurnReady(doc, signer, allSigners)) {
    return { success: false, error: "Aguarde a assinatura da parte anterior na ordem definida." };
  }
  if (
    !signer.otpVerifiedAt ||
    Date.now() - signer.otpVerifiedAt.getTime() > OTP_VERIFIED_WINDOW_MINUTES * 60_000
  ) {
    return {
      success: false,
      error: "Valide o código numérico enviado ao seu e-mail antes de concluir a assinatura.",
    };
  }
  if (!doc.originalFileKey || !doc.originalSha256) {
    return { success: false, error: "Documento congelado indisponível." };
  }

  // Upload da assinatura desenhada (PNG), se houver
  let signatureImageKey: string | null = null;
  if (params.input.signatureType === "drawn" && params.input.signatureDataUrl) {
    const base64 = params.input.signatureDataUrl.replace(/^data:image\/png;base64,/, "");
    const pngBuffer = Buffer.from(base64, "base64");
    if (pngBuffer.length < 100 || pngBuffer.length > 350_000) {
      return { success: false, error: "Imagem da assinatura inválida ou muito grande." };
    }
    signatureImageKey = buildContractSignatureImageKey(signer.companyId, doc.id, signer.id);
    await uploadContractDocumentBuffer({
      key: signatureImageKey,
      buffer: pngBuffer,
      contentType: "image/png",
    });
  }

  // Upload criptografado (AES-256-GCM) de Selfie + Documento oficial (RG/CNH) quando exigido
  let selfieImageKey: string | null = null;
  let idDocImageKey: string | null = null;

  const decodeImageDataUrl = (dataUrl: string | null | undefined): Buffer | null => {
    if (!dataUrl) return null;
    const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!match?.[2]) return null;
    const buf = Buffer.from(match[2], "base64");
    if (buf.length < 500 || buf.length > 2_600_000) return null;
    return buf;
  };

  if (signer.authMethod === "email_otp_selfie") {
    const selfieBuf = decodeImageDataUrl(params.input.selfieDataUrl);
    const idDocBuf = decodeImageDataUrl(params.input.idDocDataUrl);
    if (!selfieBuf || !idDocBuf) {
      return {
        success: false,
        error:
          "Este contrato exige foto da Selfie e foto do documento oficial (RG ou CNH) válidos para concluir a assinatura.",
      };
    }

    selfieImageKey = buildContractKycEncryptedKey(signer.companyId, doc.id, signer.id, "selfie");
    idDocImageKey = buildContractKycEncryptedKey(signer.companyId, doc.id, signer.id, "id_doc");
    await Promise.all([
      uploadEncryptedContractKycImage({ key: selfieImageKey, plainBuffer: selfieBuf }),
      uploadEncryptedContractKycImage({ key: idDocImageKey, plainBuffer: idDocBuf }),
    ]);
  }

  const now = new Date();
  const geoPayload = params.input.geolocation
    ? {
        latitude: params.input.geolocation.latitude,
        longitude: params.input.geolocation.longitude,
        accuracyMeters: params.input.geolocation.accuracyMeters,
        capturedAt: now.toISOString(),
      }
    : null;

  const { allSigned, nextSequentialSigners } = await db.transaction(async (tx) => {
    await updateContractDocumentSignerInternal(
      signer.companyId,
      signer.id,
      {
        name: params.input.signerName,
        documentCpf: params.input.documentCpf,
        status: "signed",
        signatureType: params.input.signatureType,
        signatureDisplayText:
          params.input.signatureType === "typed"
            ? params.input.signatureDisplayText || params.input.signerName
            : params.input.signerName,
        signatureImageKey,
        selfieImageKey,
        idDocImageKey,
        consentAcceptedAt: now,
        consentVersion: LEGAL_CONSENT_VERSION,
        signedAt: now,
        signedIp: params.ipAddress,
        signedUserAgent: params.userAgent,
        signedGeolocationJson: geoPayload,
        signedDocumentHashSeen: doc.originalSha256,
      },
      tx,
    );

    await appendContractDocumentEventInternal(
      signer.companyId,
      {
        documentId: doc.id,
        signerId: signer.id,
        eventType: "signed",
        actorType: "signer",
        actorLabel: params.input.signerName,
        summary: `${params.input.signerName} (CPF ${maskCpfForPublic(params.input.documentCpf)}) assinou eletronicamente o documento ${doc.code}.`,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadataJson: {
          signatureType: params.input.signatureType,
          consentVersion: LEGAL_CONSENT_VERSION,
          originalSha256: doc.originalSha256,
          hasGeolocation: Boolean(geoPayload),
          hasKycSelfieAndDoc: Boolean(selfieImageKey && idDocImageKey),
        },
      },
      tx,
    );

    const refreshedSigners = await listSignersByDocumentIdInternal(signer.companyId, doc.id, tx);
    const done = refreshedSigners.every((s) => s.status === "signed");

    if (!done) {
      await updateContractDocumentInternal(
        signer.companyId,
        doc.id,
        { status: "partially_signed" },
        tx,
      );

      let toInviteNext: ContractDocumentSignerRecord[] = [];
      if (doc.signingOrderMode === "sequential") {
        const pending = refreshedSigners.filter((s) => s.status !== "signed");
        if (pending.length > 0) {
          const nextOrder = Math.min(...pending.map((s) => s.signOrder));
          toInviteNext = pending.filter((s) => s.signOrder === nextOrder && s.status === "pending");
          for (const nextS of toInviteNext) {
            await updateContractDocumentSignerInternal(
              signer.companyId,
              nextS.id,
              { status: "invited" },
              tx,
            );
          }
        }
      }
      return { allSigned: false, nextSequentialSigners: toInviteNext };
    }

    return { allSigned: true, nextSequentialSigners: [] as ContractDocumentSignerRecord[] };
  });

  // Se houver próximos signatários no modo sequencial, dispara e-mails de convite
  if (!allSigned && nextSequentialSigners.length > 0) {
    const transport = getMailTransportStatus();
    if (transport.configured) {
      for (const nextS of nextSequentialSigners) {
        const signingUrl = buildPublicSigningUrl(nextS.publicToken);
        const rendered = renderContractInviteEmail({
          company,
          signerName: nextS.name,
          roleLabel: nextS.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[nextS.role],
          documentCode: doc.code,
          documentTitle: doc.title,
          signingUrl,
          expiresAt: doc.expiresAt,
        });
        try {
          const res = await sendTransactionalEmail({
            to: nextS.email,
            replyTo: company.email?.trim() || undefined,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
          });
          await insertContractDocumentCommunicationInternal(signer.companyId, {
            documentId: doc.id,
            signerId: nextS.id,
            channel: "email",
            kind: "invite",
            recipient: nextS.email,
            subject: rendered.subject,
            status: "sent",
            providerMessageId: res.messageId ?? null,
          });
        } catch {
          // best-effort
        }
      }
    }
  }

  // Se TODOS assinaram: gera Manifesto + mescla PDF + atualiza contrato + envia cópia final
  if (allSigned) {
    await finalizeCompletedContractDocumentInternal(signer.companyId, doc.id);
  }

  return {
    success: true,
    documentCompleted: allSigned,
    verificationCode: doc.verificationCode,
    signedAtIso: now.toISOString(),
  };
}

async function finalizeCompletedContractDocumentInternal(
  companyId: string,
  documentId: string,
): Promise<void> {
  const [doc, company, signers, events] = await Promise.all([
    getContractDocumentByIdInternal(companyId, documentId),
    db.query.companies.findFirst({ where: eq(companies.id, companyId) }),
    listSignersByDocumentIdInternal(companyId, documentId),
    listContractDocumentEventsInternal(companyId, documentId),
  ]);

  if (!doc || !company || !doc.originalFileKey || !doc.originalSha256) return;

  const originalPdfBuffer = await downloadContractDocumentBuffer(doc.originalFileKey);
  const completedAt = new Date();
  const verificationUrl = buildPublicVerificationUrl(doc.verificationCode);

  const certSigners: SignatureCertificateSigner[] = await Promise.all(
    signers.map(async (s) => {
      let sigBuf: Buffer | null = null;
      if (s.signatureImageKey) {
        try {
          sigBuf = await downloadContractDocumentBuffer(s.signatureImageKey);
        } catch {
          sigBuf = null;
        }
      }
      const geo = s.signedGeolocationJson;
      const geoLabel = geo
        ? `${geo.latitude.toFixed(5)}, ${geo.longitude.toFixed(5)}`
        : null;
      return {
        name: s.name,
        email: s.email,
        role: s.role,
        roleLabel: s.roleLabel,
        documentCpf: s.documentCpf,
        companyName: s.companyName,
        signedAt: s.signedAt ?? completedAt,
        signedIp: s.signedIp,
        signedUserAgent: s.signedUserAgent,
        signatureType: s.signatureType as SignatureCertificateSigner["signatureType"],
        signatureDisplayText: s.signatureDisplayText,
        signatureImageBuffer: sigBuf,
        geolocationLabel: geoLabel,
        otpVerifiedAt: s.otpVerifiedAt,
        authMethod: s.authMethod,
        hasKycEvidence: Boolean(s.selfieImageKey && s.idDocImageKey),
      };
    }),
  );

  const certPdfBuffer = await renderSignatureCertificatePdfBuffer({
    code: doc.code,
    title: doc.title,
    companyName: company.legalName || company.name,
    companyDocument: company.document,
    verificationCode: doc.verificationCode,
    verificationUrl,
    originalSha256: doc.originalSha256,
    completedAt,
    signers: certSigners,
    events: events.map((e) => ({
      occurredAt: e.occurredAt,
      actorLabel: e.actorLabel,
      summary: e.summary,
      ipAddress: e.ipAddress,
      eventHash: e.eventHash,
    })),
  });

  const mergedPdfBuffer = await mergePdfWithSignatureCertificate(originalPdfBuffer, certPdfBuffer);

  // Fases 3 & 4: Provedor plugável aplica Selagem PAdES (A1) + Carimbo do Tempo Oficial RFC 3161 (ACT)
  const provider = getActiveSignatureProvider();
  const sealResult = await provider.sealCompletedDocument({
    companyId,
    pdfBuffer: mergedPdfBuffer,
    documentCode: doc.code,
    verificationCode: doc.verificationCode,
  });

  const signedPdfBuffer = sealResult.pdfBuffer;
  const signedSha256 = sha256Buffer(signedPdfBuffer);
  const signedFileKey = buildContractDocumentPdfKey(companyId, doc.id, "signed");
  const signedFileName = `${doc.code}-assinado.pdf`;

  await uploadContractDocumentBuffer({
    key: signedFileKey,
    buffer: signedPdfBuffer,
    contentType: "application/pdf",
  });

  await db.transaction(async (tx) => {
    await updateContractDocumentInternal(
      companyId,
      doc.id,
      {
        status: "signed",
        completedAt,
        signedFileKey,
        signedFileName,
        signedFileSize: signedPdfBuffer.length,
        signedSha256,
        ...(sealResult.pades.sealed
          ? {
              signatureLevel: "advanced_pades" as const,
              padesSealed: true,
              padesSignerCn: sealResult.pades.signerCn,
              padesSealedAt: sealResult.pades.sealedAt,
            }
          : {}),
        ...(sealResult.tsa.stamped
          ? {
              tsaProvider: sealResult.tsa.provider,
              tsaTimestampedAt: sealResult.tsa.stampedAt,
              tsaTokenBase64: sealResult.tsa.tokenDerBase64,
            }
          : {}),
      },
      tx,
    );

    if (sealResult.pades.sealed) {
      await appendContractDocumentEventInternal(
        companyId,
        {
          documentId: doc.id,
          eventType: "pades_sealed",
          actorType: "system",
          actorLabel: "Fácila ERP · PAdES",
          summary: `PDF selado criptograficamente no padrão PAdES (ICP-Brasil A1 · ${
            sealResult.pades.source === "platform_a1"
              ? "Certificado Plataforma Fácila"
              : "Certificado do Emissor"
          }: ${sealResult.pades.signerCn}).`,
          metadataJson: {
            source: sealResult.pades.source,
            signerCn: sealResult.pades.signerCn,
            sealedAt: sealResult.pades.sealedAt.toISOString(),
          },
        },
        tx,
      );
    }

    if (sealResult.tsa.stamped) {
      await appendContractDocumentEventInternal(
        companyId,
        {
          documentId: doc.id,
          eventType: "tsa_timestamped",
          actorType: "system",
          actorLabel: "Fácila ERP · RFC 3161",
          summary: `Carimbo do Tempo oficial aplicado via ${sealResult.tsa.provider} (RFC 3161).`,
          metadataJson: {
            provider: sealResult.tsa.provider,
            stampedAt: sealResult.tsa.stampedAt.toISOString(),
          },
        },
        tx,
      );
    }

    await appendContractDocumentEventInternal(
      companyId,
      {
        documentId: doc.id,
        eventType: "completed",
        actorType: "system",
        actorLabel: "Fácila ERP",
        summary: `Todas as assinaturas foram concluídas. Certificado anexado e PDF final selado (SHA-256: ${signedSha256.slice(0, 16)}...).`,
        metadataJson: {
          signedSha256,
          signedFileSize: signedPdfBuffer.length,
          verificationCode: doc.verificationCode,
        },
      },
      tx,
    );

    if (doc.contractId) {
      const currentContract = !doc.autoActivateContractOnSign
        ? await getContractByIdInternal(doc.contractId, companyId, tx)
        : null;
      const shouldMoveToImplementation = Boolean(
        !doc.autoActivateContractOnSign &&
          currentContract &&
          (currentContract.status === "draft" || currentContract.status === "pending_signature"),
      );

      await updateContractDocumentLinkInternal(
        companyId,
        doc.contractId,
        {
          ...(doc.autoActivateContractOnSign
            ? { status: "active" as const }
            : shouldMoveToImplementation
              ? { status: "pending_activation" as const }
              : {}),
          ...(doc.kind === "main"
            ? {
                activeDocumentId: doc.id,
                fileKey: signedFileKey,
                fileName: signedFileName,
                fileSize: signedPdfBuffer.length,
                fileMime: "application/pdf",
                fileUploadedAt: completedAt,
              }
            : {}),
        },
        tx,
      );

      if (doc.autoActivateContractOnSign) {
        await appendContractDocumentEventInternal(
          companyId,
          {
            documentId: doc.id,
            eventType: "contract_activated",
            actorType: "system",
            actorLabel: "Fácila ERP",
            summary: `Contrato financeiro ativado automaticamente após a assinatura de todas as partes.`,
            metadataJson: { contractId: doc.contractId },
          },
          tx,
        );
      }
    }
  });

  // Envia cópia final assinada em anexo para todos os signatários (best-effort)
  const transport = getMailTransportStatus();
  if (transport.configured) {
    for (const s of signers) {
      const rendered = renderContractCompletedEmail({
        company,
        recipientName: s.name,
        documentCode: doc.code,
        documentTitle: doc.title,
        verificationCode: doc.verificationCode,
        verificationUrl,
        signedSha256,
      });
      try {
        const res = await sendTransactionalEmail({
          to: s.email,
          replyTo: company.email?.trim() || undefined,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          attachments: [
            {
              filename: signedFileName,
              content: signedPdfBuffer,
              contentType: "application/pdf",
            },
          ],
        });
        await insertContractDocumentCommunicationInternal(companyId, {
          documentId: doc.id,
          signerId: s.id,
          channel: "email",
          kind: "signed_copy",
          recipient: s.email,
          subject: rendered.subject,
          status: "sent",
          providerMessageId: res.messageId ?? null,
        });
      } catch (err) {
        await insertContractDocumentCommunicationInternal(companyId, {
          documentId: doc.id,
          signerId: s.id,
          channel: "email",
          kind: "signed_copy",
          recipient: s.email,
          subject: rendered.subject,
          status: "failed",
          errorMessage: err instanceof Error ? err.message.slice(0, 500) : "Erro SMTP",
        });
      }
    }
  }
}

export async function rejectSignerDocumentService(params: {
  publicToken: string;
  reason: string;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<{ success: true } | { success: false; error: string }> {
  const signer = await getSignerByPublicTokenInternal(params.publicToken);
  if (!signer) return { success: false, error: "Link de assinatura inválido." };

  const doc = await getContractDocumentByIdInternal(signer.companyId, signer.documentId);
  if (!doc) return { success: false, error: "Documento não encontrado." };
  if (doc.status !== "pending_signature" && doc.status !== "partially_signed") {
    return { success: false, error: "Este documento não pode mais ser recusado." };
  }
  if (signer.status === "signed") {
    return { success: false, error: "Você já assinou este documento." };
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await updateContractDocumentSignerInternal(
      signer.companyId,
      signer.id,
      {
        status: "rejected",
        rejectedAt: now,
        rejectionReason: params.reason,
      },
      tx,
    );
    await updateContractDocumentInternal(
      signer.companyId,
      doc.id,
      { status: "rejected" },
      tx,
    );
    await appendContractDocumentEventInternal(
      signer.companyId,
      {
        documentId: doc.id,
        signerId: signer.id,
        eventType: "rejected",
        actorType: "signer",
        actorLabel: signer.name,
        summary: `${signer.name} recusou / solicitou revisão no documento ${doc.code}. Motivo: ${params.reason}`,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadataJson: { reason: params.reason },
      },
      tx,
    );
  });

  return { success: true };
}

/**
 * Contra-assinatura em 1 clique pela Contratada (usuário backoffice/admin autenticado no ERP),
 * dispensando OTP externo pois a identidade já está autenticada via sessão Auth.js.
 */
export async function signAsCompanyRepresentativeService(
  ctx: CompanyContext,
  input: ContractorOneClickSignInput,
  meta: { actorLabel?: string | null; ipAddress: string | null; userAgent: string | null },
): Promise<{ success: true; documentCompleted: boolean } | { success: false; error: string }> {
  if (!can(ctx, "contract-documents:manage")) {
    throw new ForbiddenError();
  }

  const [doc, signer, company, allSigners] = await Promise.all([
    getContractDocumentByIdInternal(ctx.companyId, input.documentId),
    getSignerByIdInternal(ctx.companyId, input.signerId),
    db.query.companies.findFirst({ where: eq(companies.id, ctx.companyId) }),
    listSignersByDocumentIdInternal(ctx.companyId, input.documentId),
  ]);

  if (!doc || !signer || signer.documentId !== doc.id || !company) {
    return { success: false, error: "Documento ou signatário não encontrado." };
  }
  if (signer.role !== "contractor" && signer.role !== "legal_representative") {
    return {
      success: false,
      error: "A contra-assinatura rápida é permitida apenas para representantes da Contratada.",
    };
  }
  if (doc.status !== "pending_signature" && doc.status !== "partially_signed") {
    return { success: false, error: "Este documento não está aberto para assinatura." };
  }
  if (signer.status === "signed") {
    return { success: false, error: "Este signatário já concluiu a assinatura." };
  }
  if (!isSignerTurnReady(doc, signer, allSigners)) {
    return { success: false, error: "Aguarde a conclusão da parte anterior na ordem sequencial." };
  }
  if (!doc.originalFileKey || !doc.originalSha256) {
    return { success: false, error: "Documento congelado indisponível." };
  }

  const now = new Date();
  const { allSigned, nextSequentialSigners } = await db.transaction(async (tx) => {
    await updateContractDocumentSignerInternal(
      ctx.companyId,
      signer.id,
      {
        name: input.signerName,
        documentCpf: input.documentCpf,
        status: "signed",
        signatureType: "typed",
        signatureDisplayText: input.signatureDisplayText || input.signerName,
        consentAcceptedAt: now,
        consentVersion: LEGAL_CONSENT_VERSION,
        signedAt: now,
        signedIp: meta.ipAddress,
        signedUserAgent: meta.userAgent,
        signedDocumentHashSeen: doc.originalSha256,
      },
      tx,
    );

    await appendContractDocumentEventInternal(
      ctx.companyId,
      {
        documentId: doc.id,
        signerId: signer.id,
        eventType: "signed",
        actorType: "internal_user",
        actorUserId: ctx.userId,
        actorLabel: meta.actorLabel || input.signerName,
        summary: `${input.signerName} (Contratada · sessão autenticada ERP, CPF ${maskCpfForPublic(input.documentCpf)}) assinou o documento ${doc.code}.`,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadataJson: {
          mode: "contractor_one_click",
          consentVersion: LEGAL_CONSENT_VERSION,
          originalSha256: doc.originalSha256,
        },
      },
      tx,
    );

    const refreshedSigners = await listSignersByDocumentIdInternal(ctx.companyId, doc.id, tx);
    const done = refreshedSigners.every((s) => s.status === "signed");

    if (!done) {
      await updateContractDocumentInternal(
        ctx.companyId,
        doc.id,
        { status: "partially_signed" },
        tx,
      );
      let toInviteNext: ContractDocumentSignerRecord[] = [];
      if (doc.signingOrderMode === "sequential") {
        const pending = refreshedSigners.filter((s) => s.status !== "signed");
        if (pending.length > 0) {
          const nextOrder = Math.min(...pending.map((s) => s.signOrder));
          toInviteNext = pending.filter((s) => s.signOrder === nextOrder && s.status === "pending");
          for (const nextS of toInviteNext) {
            await updateContractDocumentSignerInternal(
              ctx.companyId,
              nextS.id,
              { status: "invited" },
              tx,
            );
          }
        }
      }
      return { allSigned: false, nextSequentialSigners: toInviteNext };
    }
    return { allSigned: true, nextSequentialSigners: [] as ContractDocumentSignerRecord[] };
  });

  if (!allSigned && nextSequentialSigners.length > 0) {
    const transport = getMailTransportStatus();
    if (transport.configured) {
      for (const nextS of nextSequentialSigners) {
        const signingUrl = buildPublicSigningUrl(nextS.publicToken);
        const rendered = renderContractInviteEmail({
          company,
          signerName: nextS.name,
          roleLabel: nextS.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[nextS.role],
          documentCode: doc.code,
          documentTitle: doc.title,
          signingUrl,
          expiresAt: doc.expiresAt,
        });
        try {
          const res = await sendTransactionalEmail({
            to: nextS.email,
            replyTo: company.email?.trim() || undefined,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
          });
          await insertContractDocumentCommunicationInternal(ctx.companyId, {
            documentId: doc.id,
            signerId: nextS.id,
            channel: "email",
            kind: "invite",
            recipient: nextS.email,
            subject: rendered.subject,
            status: "sent",
            providerMessageId: res.messageId ?? null,
            sentByUserId: ctx.userId,
          });
        } catch {
          // best-effort
        }
      }
    }
  }

  if (allSigned) {
    await finalizeCompletedContractDocumentInternal(ctx.companyId, doc.id);
  }

  return { success: true, documentCompleted: allSigned };
}

export function verifyAuditEventChainIntegrity(
  events: Array<{
    documentId: string;
    signerId: string | null;
    eventType: string;
    actorType: string;
    actorLabel: string | null;
    summary: string;
    ipAddress: string | null;
    occurredAt: Date;
    metadataJson: Record<string, unknown> | null;
    previousEventHash: string | null;
    eventHash: string;
  }>,
): boolean {
  let prevHash: string | null = null;
  for (const evt of events) {
    if (evt.previousEventHash !== prevHash) return false;
    const recomputed = computeContractEventHash({
      previousEventHash: evt.previousEventHash,
      documentId: evt.documentId,
      signerId: evt.signerId,
      eventType: evt.eventType,
      actorType: evt.actorType,
      actorLabel: evt.actorLabel,
      summary: evt.summary,
      ipAddress: evt.ipAddress,
      occurredAtIso: evt.occurredAt.toISOString(),
      metadataJson: evt.metadataJson,
    });
    if (recomputed !== evt.eventHash) return false;
    prevHash = evt.eventHash;
  }
  return true;
}

export async function loadPublicVerificationByCode(verificationCode: string) {
  const doc = await getContractDocumentByVerificationCodeInternal(verificationCode);
  if (!doc) return null;

  const [company, signers, events] = await Promise.all([
    db.query.companies.findFirst({ where: eq(companies.id, doc.companyId) }),
    listSignersByDocumentIdInternal(doc.companyId, doc.id),
    listContractDocumentEventsInternal(doc.companyId, doc.id),
  ]);

  if (!company) return null;

  const chainValid = verifyAuditEventChainIntegrity(events);

  return {
    verificationCode: doc.verificationCode,
    code: doc.code,
    title: doc.title,
    status: doc.status,
    signatureLevel: doc.signatureLevel,
    companyName: company.legalName || company.name,
    companyDocument: company.document,
    originalSha256: doc.originalSha256,
    signedSha256: doc.signedSha256,
    padesSealed: doc.padesSealed,
    padesSignerCn: doc.padesSignerCn,
    tsaProvider: doc.tsaProvider,
    tsaTimestampedAt: doc.tsaTimestampedAt ? doc.tsaTimestampedAt.toISOString() : null,
    hasTsaToken: Boolean(doc.tsaTokenBase64),
    sentAt: doc.sentAt ? doc.sentAt.toISOString() : null,
    completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
    chainValid,
    eventsCount: events.length,
    signers: signers.map((s) => ({
      name: s.name,
      roleLabel: s.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[s.role],
      maskedCpf: maskCpfForPublic(s.documentCpf),
      maskedEmail: maskEmailForPublic(s.email),
      status: s.status,
      signedAt: s.signedAt ? s.signedAt.toISOString() : null,
      authMethod: s.authMethod,
      hasKycEvidence: Boolean(s.selfieImageKey && s.idDocImageKey),
    })),
  };
}
