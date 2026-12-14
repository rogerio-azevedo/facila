import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";

import { DocumentDetailWorkspace } from "@/components/contracts/document-detail-workspace";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  buildPublicSigningUrl,
  buildPublicVerificationUrl,
} from "@/lib/contract-document-email";
import { renderTiptapDocToSafeHtml } from "@/lib/contract-variables";
import { verifyAuditEventChainIntegrity } from "@/server/contracts/signature-engine-service";
import { getClientByIdInternal } from "@/server/dal/clients";
import { listContractDocumentEventsInternal } from "@/server/dal/contract-document-events";
import { listSignersByDocumentIdInternal } from "@/server/dal/contract-document-signers";
import { getContractDocumentById } from "@/server/dal/contract-documents";
import { getContractByIdInternal } from "@/server/dal/contracts";
import { db } from "@/server/db";
import { companies } from "@/server/db/schema";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function ContractDocumentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const ctx = await requireCompanyPagePermission("contract-documents:follow-up");
  const { id } = await params;

  const doc = await getContractDocumentById(id);
  if (!doc) {
    notFound();
  }

  const [company, signers, events, contractRow, clientRow] = await Promise.all([
    db.query.companies.findFirst({ where: eq(companies.id, ctx.companyId) }),
    listSignersByDocumentIdInternal(ctx.companyId, doc.id),
    listContractDocumentEventsInternal(ctx.companyId, doc.id),
    doc.contractId
      ? getContractByIdInternal(doc.contractId, ctx.companyId)
      : Promise.resolve(null),
    doc.clientId ? getClientByIdInternal(ctx.companyId, doc.clientId) : Promise.resolve(null),
  ]);

  const canManage = can(ctx, "contract-documents:manage");
  const canAuditKyc = can(ctx, "contract-settings:manage");
  const chainValid = verifyAuditEventChainIntegrity(events);
  const backHref = !can(ctx, "contracts:read")
    ? "/crm"
    : doc.contractId
      ? `/contracts/${doc.contractId}`
      : "/contracts/documents";

  return (
    <div className="space-y-4">
      <PageHeader
        title={`${doc.code} — ${doc.title}`}
        description="Gerencie signatários, envie lembretes por e-mail/WhatsApp e acompanhe a trilha de auditoria."
        actions={
          <Button variant="outline" asChild>
            <Link href={backHref}>Voltar</Link>
          </Button>
        }
      />

      <DocumentDetailWorkspace
        canManage={canManage}
        canAuditKyc={canAuditKyc}
        companyName={company?.name ?? "Empresa"}
        document={{
          id: doc.id,
          code: doc.code,
          title: doc.title,
          kind: doc.kind,
          sourceMode: doc.sourceMode,
          status: doc.status,
          contractId: doc.contractId,
          contractName: contractRow?.name ?? null,
          clientId: doc.clientId,
          clientName: clientRow?.name ?? null,
          signingOrderMode: doc.signingOrderMode,
          autoActivateContractOnSign: doc.autoActivateContractOnSign,
          editorContentJson: doc.editorContentJson,
          renderedHtml: doc.renderedContentJson
            ? renderTiptapDocToSafeHtml(doc.renderedContentJson)
            : null,
          originalFileName: doc.originalFileName,
          originalSha256: doc.originalSha256,
          signedFileName: doc.signedFileName,
          signedSha256: doc.signedSha256,
          padesSealed: doc.padesSealed,
          padesSignerCn: doc.padesSignerCn,
          tsaProvider: doc.tsaProvider,
          tsaTimestampedAt: doc.tsaTimestampedAt ? doc.tsaTimestampedAt.toISOString() : null,
          hasTsaToken: Boolean(doc.tsaTokenBase64),
          verificationCode: doc.verificationCode,
          verificationUrl: buildPublicVerificationUrl(doc.verificationCode),
          sentAt: doc.sentAt ? doc.sentAt.toISOString() : null,
          expiresAt: doc.expiresAt ? doc.expiresAt.toISOString() : null,
          completedAt: doc.completedAt ? doc.completedAt.toISOString() : null,
          cancelReason: doc.cancelReason,
        }}
        signers={signers.map((s) => ({
          id: s.id,
          role: s.role,
          roleLabel: s.roleLabel,
          name: s.name,
          email: s.email,
          phoneWhatsapp: s.phoneWhatsapp,
          documentCpf: s.documentCpf,
          authMethod: s.authMethod,
          hasKycEvidence: Boolean(s.selfieImageKey && s.idDocImageKey),
          signOrder: s.signOrder,
          status: s.status,
          publicToken: s.publicToken,
          signingUrl: buildPublicSigningUrl(s.publicToken),
          viewCount: s.viewCount,
          signedAt: s.signedAt ? s.signedAt.toISOString() : null,
          signedIp: s.signedIp,
          rejectionReason: s.rejectionReason,
        }))}
        events={events.map((e) => ({
          id: e.id,
          eventType: e.eventType,
          actorLabel: e.actorLabel,
          summary: e.summary,
          ipAddress: e.ipAddress,
          eventHash: e.eventHash,
          occurredAt: e.occurredAt.toISOString(),
        }))}
        chainValid={chainValid}
      />
    </div>
  );
}
