import "server-only";

import { and, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";

import type { ContractDocumentStatus } from "@/schemas/contract-documents";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import {
  contractDocuments,
  type TemplatePageSettings,
  type TiptapDocJson,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type ContractDocumentRecord = typeof contractDocuments.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listContractDocuments(options?: {
  q?: string;
  status?: ContractDocumentStatus;
  contractId?: string;
  clientId?: string;
  limit?: number;
}): Promise<ContractDocumentRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-documents:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(contractDocuments.companyId, ctx.companyId),
    isNull(contractDocuments.archivedAt),
  ];

  if (options?.status) {
    conditions.push(eq(contractDocuments.status, options.status));
  }
  if (options?.contractId) {
    conditions.push(eq(contractDocuments.contractId, options.contractId));
  }
  if (options?.clientId) {
    conditions.push(eq(contractDocuments.clientId, options.clientId));
  }
  if (options?.q?.trim()) {
    const term = `%${options.q.trim()}%`;
    conditions.push(
      or(
        ilike(contractDocuments.code, term),
        ilike(contractDocuments.title, term),
        ilike(contractDocuments.verificationCode, term),
      )!,
    );
  }

  return db
    .select()
    .from(contractDocuments)
    .where(and(...conditions))
    .orderBy(desc(contractDocuments.createdAt))
    .limit(options?.limit ?? 100);
}

export async function listContractDocumentsByContractIdsInternal(
  companyId: string,
  contractIds: string[],
  tx?: DbTransaction,
): Promise<ContractDocumentRecord[]> {
  if (contractIds.length === 0) return [];
  return dbOrTx(tx)
    .select()
    .from(contractDocuments)
    .where(
      and(
        eq(contractDocuments.companyId, companyId),
        inArray(contractDocuments.contractId, contractIds),
        isNull(contractDocuments.archivedAt),
      ),
    )
    .orderBy(desc(contractDocuments.createdAt));
}

export async function listContractDocumentsByProposalIdsInternal(
  companyId: string,
  proposalIds: string[],
  tx?: DbTransaction,
): Promise<ContractDocumentRecord[]> {
  if (proposalIds.length === 0) return [];
  return dbOrTx(tx)
    .select()
    .from(contractDocuments)
    .where(
      and(
        eq(contractDocuments.companyId, companyId),
        inArray(contractDocuments.proposalId, proposalIds),
        isNull(contractDocuments.archivedAt),
      ),
    )
    .orderBy(desc(contractDocuments.createdAt));
}

export async function getContractDocumentById(
  documentId: string,
): Promise<ContractDocumentRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-documents:read") && !can(ctx, "contract-documents:follow-up")) {
    throw new ForbiddenError();
  }

  const row = await db.query.contractDocuments.findFirst({
    where: and(
      eq(contractDocuments.id, documentId),
      eq(contractDocuments.companyId, ctx.companyId),
      isNull(contractDocuments.archivedAt),
    ),
  });
  return row ?? null;
}

export async function getContractDocumentByIdInternal(
  companyId: string,
  documentId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentRecord | null> {
  const row = await dbOrTx(tx).query.contractDocuments.findFirst({
    where: and(
      eq(contractDocuments.id, documentId),
      eq(contractDocuments.companyId, companyId),
      isNull(contractDocuments.archivedAt),
    ),
  });
  return row ?? null;
}

export async function getContractDocumentByVerificationCodeInternal(
  verificationCode: string,
  tx?: DbTransaction,
): Promise<ContractDocumentRecord | null> {
  const normalized = verificationCode.trim().toUpperCase();
  if (!normalized) return null;

  const row = await dbOrTx(tx).query.contractDocuments.findFirst({
    where: and(
      eq(contractDocuments.verificationCode, normalized),
      isNull(contractDocuments.archivedAt),
    ),
  });
  return row ?? null;
}

export async function createContractDocumentInternal(
  companyId: string,
  data: {
    documentNumber: number;
    code: string;
    title: string;
    kind: ContractDocumentRecord["kind"];
    sourceMode: ContractDocumentRecord["sourceMode"];
    status?: ContractDocumentRecord["status"];
    contractId?: string | null;
    clientId?: string | null;
    templateId?: string | null;
    templateVersion?: number | null;
    proposalId?: string | null;
    salesOrderId?: string | null;
    serviceOrderId?: string | null;
    readjustmentId?: string | null;
    parentDocumentId?: string | null;
    signingOrderMode?: "parallel" | "sequential";
    signatureLevel?: "advanced" | "advanced_pades" | "qualified_icp";
    autoActivateContractOnSign?: boolean;
    editorContentJson?: TiptapDocJson | null;
    renderedContentJson?: TiptapDocJson | null;
    customFieldValuesJson?: Record<string, string>;
    contextSnapshotJson?: Record<string, unknown> | null;
    pageSettingsJson?: TemplatePageSettings;
    originalFileKey?: string | null;
    originalFileName?: string | null;
    originalFileSize?: number | null;
    originalSha256?: string | null;
    verificationCode: string;
    expiresAt?: Date | null;
    notes?: string | null;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<ContractDocumentRecord> {
  const [row] = await dbOrTx(tx)
    .insert(contractDocuments)
    .values({
      companyId,
      documentNumber: data.documentNumber,
      code: data.code,
      title: data.title,
      kind: data.kind,
      sourceMode: data.sourceMode,
      status: data.status ?? "draft",
      contractId: data.contractId ?? null,
      clientId: data.clientId ?? null,
      templateId: data.templateId ?? null,
      templateVersion: data.templateVersion ?? null,
      proposalId: data.proposalId ?? null,
      salesOrderId: data.salesOrderId ?? null,
      serviceOrderId: data.serviceOrderId ?? null,
      readjustmentId: data.readjustmentId ?? null,
      parentDocumentId: data.parentDocumentId ?? null,
      signingOrderMode: data.signingOrderMode ?? "parallel",
      signatureLevel: data.signatureLevel ?? "advanced",
      autoActivateContractOnSign: data.autoActivateContractOnSign ?? false,
      editorContentJson: data.editorContentJson ?? null,
      renderedContentJson: data.renderedContentJson ?? null,
      customFieldValuesJson: data.customFieldValuesJson ?? {},
      contextSnapshotJson: data.contextSnapshotJson ?? null,
      pageSettingsJson: data.pageSettingsJson ?? {},
      originalFileKey: data.originalFileKey ?? null,
      originalFileName: data.originalFileName ?? null,
      originalFileSize: data.originalFileSize ?? null,
      originalSha256: data.originalSha256 ?? null,
      verificationCode: data.verificationCode,
      expiresAt: data.expiresAt ?? null,
      notes: data.notes ?? null,
      createdByUserId: data.createdByUserId ?? null,
    })
    .returning();

  return row!;
}

export async function updateContractDocumentInternal(
  companyId: string,
  documentId: string,
  patch: Partial<
    Pick<
      ContractDocumentRecord,
      | "title"
      | "kind"
      | "status"
      | "signingOrderMode"
      | "signatureLevel"
      | "autoActivateContractOnSign"
      | "editorContentJson"
      | "renderedContentJson"
      | "customFieldValuesJson"
      | "contextSnapshotJson"
      | "pageSettingsJson"
      | "originalFileKey"
      | "originalFileName"
      | "originalFileSize"
      | "originalSha256"
      | "signedFileKey"
      | "signedFileName"
      | "signedFileSize"
      | "signedSha256"
      | "padesSealed"
      | "padesSignerCn"
      | "padesSealedAt"
      | "tsaProvider"
      | "tsaTimestampedAt"
      | "tsaTokenBase64"
      | "sentAt"
      | "expiresAt"
      | "completedAt"
      | "canceledAt"
      | "cancelReason"
      | "notes"
      | "archivedAt"
    >
  >,
  tx?: DbTransaction,
): Promise<ContractDocumentRecord | null> {
  const [row] = await dbOrTx(tx)
    .update(contractDocuments)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(and(eq(contractDocuments.id, documentId), eq(contractDocuments.companyId, companyId)))
    .returning();

  return row ?? null;
}
