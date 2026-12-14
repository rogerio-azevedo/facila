import "server-only";

import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { contractDocumentSigners, type SignerGeolocation } from "@/server/db/schema";

export type ContractDocumentSignerRecord = typeof contractDocumentSigners.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listSignersByDocumentIdInternal(
  companyId: string,
  documentId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(contractDocumentSigners)
    .where(
      and(
        eq(contractDocumentSigners.companyId, companyId),
        eq(contractDocumentSigners.documentId, documentId),
      ),
    )
    .orderBy(asc(contractDocumentSigners.signOrder), asc(contractDocumentSigners.createdAt));
}

export async function listSignersByDocumentIdsInternal(
  companyId: string,
  documentIds: string[],
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord[]> {
  if (documentIds.length === 0) return [];
  return dbOrTx(tx)
    .select()
    .from(contractDocumentSigners)
    .where(
      and(
        eq(contractDocumentSigners.companyId, companyId),
        inArray(contractDocumentSigners.documentId, documentIds),
      ),
    )
    .orderBy(asc(contractDocumentSigners.signOrder), asc(contractDocumentSigners.createdAt));
}

export async function getSignerByIdInternal(
  companyId: string,
  signerId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord | null> {
  const row = await dbOrTx(tx).query.contractDocumentSigners.findFirst({
    where: and(
      eq(contractDocumentSigners.id, signerId),
      eq(contractDocumentSigners.companyId, companyId),
    ),
  });
  return row ?? null;
}

export async function getSignerByPublicTokenInternal(
  publicToken: string,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord | null> {
  const cleaned = publicToken.trim();
  if (!cleaned) return null;

  const row = await dbOrTx(tx).query.contractDocumentSigners.findFirst({
    where: eq(contractDocumentSigners.publicToken, cleaned),
  });
  return row ?? null;
}

export async function createContractDocumentSignerInternal(
  companyId: string,
  data: {
    documentId: string;
    role: ContractDocumentSignerRecord["role"];
    roleLabel?: string | null;
    name: string;
    email: string;
    phoneWhatsapp?: string | null;
    documentCpf?: string | null;
    companyName?: string | null;
    signOrder?: number;
    authMethod?: "email_otp" | "email_otp_selfie" | "company_user_a1";
    status?: ContractDocumentSignerRecord["status"];
    publicToken: string;
  },
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord> {
  const [row] = await dbOrTx(tx)
    .insert(contractDocumentSigners)
    .values({
      companyId,
      documentId: data.documentId,
      role: data.role,
      roleLabel: data.roleLabel ?? null,
      name: data.name,
      email: data.email,
      phoneWhatsapp: data.phoneWhatsapp ?? null,
      documentCpf: data.documentCpf ?? null,
      companyName: data.companyName ?? null,
      signOrder: data.signOrder ?? 1,
      authMethod: data.authMethod ?? "email_otp",
      status: data.status ?? "pending",
      publicToken: data.publicToken,
    })
    .returning();

  return row!;
}

export async function deleteContractDocumentSignerInternal(
  companyId: string,
  signerId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord | null> {
  const [row] = await dbOrTx(tx)
    .delete(contractDocumentSigners)
    .where(
      and(
        eq(contractDocumentSigners.id, signerId),
        eq(contractDocumentSigners.companyId, companyId),
      ),
    )
    .returning();
  return row ?? null;
}

export async function updateContractDocumentSignerInternal(
  companyId: string,
  signerId: string,
  patch: Partial<{
    role: ContractDocumentSignerRecord["role"];
    roleLabel: string | null;
    name: string;
    email: string;
    phoneWhatsapp: string | null;
    documentCpf: string | null;
    companyName: string | null;
    signOrder: number;
    status: ContractDocumentSignerRecord["status"];
    otpHash: string | null;
    otpSalt: string | null;
    otpExpiresAt: Date | null;
    otpAttempts: number;
    otpSentAt: Date | null;
    otpVerifiedAt: Date | null;
    signatureType: "drawn" | "typed" | "certificate_a1" | null;
    signatureDisplayText: string | null;
    signatureImageKey: string | null;
    selfieImageKey: string | null;
    idDocImageKey: string | null;
    consentAcceptedAt: Date | null;
    consentVersion: string | null;
    firstViewedAt: Date | null;
    lastViewedAt: Date | null;
    signedAt: Date | null;
    signedIp: string | null;
    signedUserAgent: string | null;
    signedGeolocationJson: SignerGeolocation | null;
    signedDocumentHashSeen: string | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
  }>,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord | null> {
  const [row] = await dbOrTx(tx)
    .update(contractDocumentSigners)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contractDocumentSigners.id, signerId),
        eq(contractDocumentSigners.companyId, companyId),
      ),
    )
    .returning();
  return row ?? null;
}

export async function recordSignerViewInternal(
  companyId: string,
  signerId: string,
  tx?: DbTransaction,
): Promise<ContractDocumentSignerRecord | null> {
  const now = new Date();
  const [row] = await dbOrTx(tx)
    .update(contractDocumentSigners)
    .set({
      firstViewedAt: sql`COALESCE(${contractDocumentSigners.firstViewedAt}, ${now})`,
      lastViewedAt: now,
      viewCount: sql`${contractDocumentSigners.viewCount} + 1`,
      status: sql`CASE WHEN ${contractDocumentSigners.status} IN ('pending', 'invited') THEN 'viewed'::contract_signer_status ELSE ${contractDocumentSigners.status} END`,
      updatedAt: now,
    })
    .where(
      and(
        eq(contractDocumentSigners.id, signerId),
        eq(contractDocumentSigners.companyId, companyId),
      ),
    )
    .returning();
  return row ?? null;
}
