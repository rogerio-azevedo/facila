import "server-only";

import { and, asc, eq, inArray, lte } from "drizzle-orm";

import type { ProxyCertificateUpdateInput } from "@/schemas/proxy-certificates";
import { db } from "@/server/db";
import { proxyCertificates } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type ProxyCertificateRecord = typeof proxyCertificates.$inferSelect;

export type ProxyCertificateListItem = {
  id: string;
  label: string;
  holderType: "cpf" | "cnpj";
  holderDocument: string;
  holderName: string;
  certificateFileName: string;
  certificateUploadedAt: Date;
  certificateExpiresAt: Date;
  certificateSubjectCn: string;
  status: "active" | "inactive";
  createdAt: Date;
};

export type ProxyCertificateOption = {
  id: string;
  label: string;
  holderType: "cpf" | "cnpj";
  holderDocument: string;
  holderName: string;
  certificateExpiresAt: Date;
  status: "active" | "inactive";
};

export function isDuplicateProxyCertificateDocumentError(error: unknown) {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as { code?: string }).code === "23505" &&
    error.message.includes("proxy_certificates_company_doc_idx")
  );
}

export async function listProxyCertificates(): Promise<ProxyCertificateListItem[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: proxyCertificates.id,
      label: proxyCertificates.label,
      holderType: proxyCertificates.holderType,
      holderDocument: proxyCertificates.holderDocument,
      holderName: proxyCertificates.holderName,
      certificateFileName: proxyCertificates.certificateFileName,
      certificateUploadedAt: proxyCertificates.certificateUploadedAt,
      certificateExpiresAt: proxyCertificates.certificateExpiresAt,
      certificateSubjectCn: proxyCertificates.certificateSubjectCn,
      status: proxyCertificates.status,
      createdAt: proxyCertificates.createdAt,
    })
    .from(proxyCertificates)
    .where(eq(proxyCertificates.companyId, ctx.companyId))
    .orderBy(asc(proxyCertificates.label));
}

export async function listActiveProxyCertificateOptions(): Promise<ProxyCertificateOption[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  return db
    .select({
      id: proxyCertificates.id,
      label: proxyCertificates.label,
      holderType: proxyCertificates.holderType,
      holderDocument: proxyCertificates.holderDocument,
      holderName: proxyCertificates.holderName,
      certificateExpiresAt: proxyCertificates.certificateExpiresAt,
      status: proxyCertificates.status,
    })
    .from(proxyCertificates)
    .where(
      and(
        eq(proxyCertificates.companyId, ctx.companyId),
        eq(proxyCertificates.status, "active"),
      ),
    )
    .orderBy(asc(proxyCertificates.label));
}

export async function listProxyCertificateNamesByIds(
  ids: string[],
): Promise<Array<{ id: string; label: string; holderType: "cpf" | "cnpj" }>> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read") && !can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  if (ids.length === 0) {
    return [];
  }

  return db
    .select({
      id: proxyCertificates.id,
      label: proxyCertificates.label,
      holderType: proxyCertificates.holderType,
    })
    .from(proxyCertificates)
    .where(
      and(eq(proxyCertificates.companyId, ctx.companyId), inArray(proxyCertificates.id, ids)),
    );
}

export async function listExpiringProxyCertificates(
  withinDays = 30,
): Promise<
  Array<{
    id: string;
    label: string;
    holderType: "cpf" | "cnpj";
    certificateExpiresAt: Date;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const limitDate = new Date();
  limitDate.setDate(limitDate.getDate() + withinDays);

  return db
    .select({
      id: proxyCertificates.id,
      label: proxyCertificates.label,
      holderType: proxyCertificates.holderType,
      certificateExpiresAt: proxyCertificates.certificateExpiresAt,
    })
    .from(proxyCertificates)
    .where(
      and(
        eq(proxyCertificates.companyId, ctx.companyId),
        eq(proxyCertificates.status, "active"),
        lte(proxyCertificates.certificateExpiresAt, limitDate),
      ),
    )
    .orderBy(asc(proxyCertificates.certificateExpiresAt));
}

export async function getProxyCertificateByIdInternal(
  companyId: string,
  id: string,
): Promise<ProxyCertificateRecord | null> {
  const row = await db.query.proxyCertificates.findFirst({
    where: and(eq(proxyCertificates.id, id), eq(proxyCertificates.companyId, companyId)),
  });

  return row ?? null;
}

export async function getProxyCertificateById(
  id: string,
): Promise<ProxyCertificateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read") && !can(ctx, "accounts-receivable:read")) {
    throw new ForbiddenError();
  }

  return getProxyCertificateByIdInternal(ctx.companyId, id);
}

export async function getProxyCertificateSummary(
  id: string,
): Promise<ProxyCertificateOption | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.proxyCertificates.findFirst({
    columns: {
      id: true,
      label: true,
      holderType: true,
      holderDocument: true,
      holderName: true,
      certificateExpiresAt: true,
      status: true,
    },
    where: and(eq(proxyCertificates.id, id), eq(proxyCertificates.companyId, ctx.companyId)),
  });

  return row ?? null;
}

export async function getProxyCertificateByDocument(
  holderDocument: string,
): Promise<ProxyCertificateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const row = await db.query.proxyCertificates.findFirst({
    where: and(
      eq(proxyCertificates.companyId, ctx.companyId),
      eq(proxyCertificates.holderDocument, holderDocument),
    ),
  });

  return row ?? null;
}

export async function createProxyCertificate(input: {
  id: string;
  label: string;
  holderType: "cpf" | "cnpj";
  holderDocument: string;
  holderName: string;
  certificateFileKey: string;
  certificateFileName: string;
  certificateUploadedAt: Date;
  certificateExpiresAt: Date;
  certificateSubjectCn: string;
  certificatePasswordCiphertext: string;
}): Promise<ProxyCertificateRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .insert(proxyCertificates)
    .values({
      id: input.id,
      companyId: ctx.companyId,
      label: input.label,
      holderType: input.holderType,
      holderDocument: input.holderDocument,
      holderName: input.holderName,
      certificateFileKey: input.certificateFileKey,
      certificateFileName: input.certificateFileName,
      certificateUploadedAt: input.certificateUploadedAt,
      certificateExpiresAt: input.certificateExpiresAt,
      certificateSubjectCn: input.certificateSubjectCn,
      certificatePasswordCiphertext: input.certificatePasswordCiphertext,
      status: "active",
    })
    .returning();

  return row!;
}

export async function updateProxyCertificateFile(
  id: string,
  meta: {
    holderName: string;
    certificateFileKey: string;
    certificateFileName: string;
    certificateUploadedAt: Date;
    certificateExpiresAt: Date;
    certificateSubjectCn: string;
    certificatePasswordCiphertext: string;
  },
): Promise<ProxyCertificateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .update(proxyCertificates)
    .set({
      ...meta,
      updatedAt: new Date(),
    })
    .where(and(eq(proxyCertificates.id, id), eq(proxyCertificates.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function updateProxyCertificateMeta(
  id: string,
  input: ProxyCertificateUpdateInput,
): Promise<ProxyCertificateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .update(proxyCertificates)
    .set({
      label: input.label,
      status: input.status,
      updatedAt: new Date(),
    })
    .where(and(eq(proxyCertificates.id, id), eq(proxyCertificates.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}

export async function deleteProxyCertificate(id: string): Promise<ProxyCertificateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:credentials")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .delete(proxyCertificates)
    .where(and(eq(proxyCertificates.id, id), eq(proxyCertificates.companyId, ctx.companyId)))
    .returning();

  return row ?? null;
}
