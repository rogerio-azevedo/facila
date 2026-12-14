"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";

import {
  contractDocumentSignerSchema,
  contractorOneClickSignSchema,
} from "@/schemas/contract-document-signers";
import { auth } from "@/server/auth";
import {
  addSignerToDocumentService,
  removeSignerFromDocumentService,
} from "@/server/contracts/documents-service";
import { signAsCompanyRepresentativeService } from "@/server/contracts/signature-engine-service";
import { requireCompanyContext } from "@/server/dal/context";

export async function addContractDocumentSignerAction(
  documentId: string,
  input: unknown,
): Promise<{ success: boolean; signerId?: string; error?: string }> {
  const parsed = contractDocumentSignerSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Verifique os dados do signatário.",
    };
  }

  const ctx = await requireCompanyContext();
  const res = await addSignerToDocumentService(ctx, documentId, parsed.data);
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${documentId}`);
  return { success: true, signerId: res.signer.id };
}

export async function removeContractDocumentSignerAction(
  documentId: string,
  signerId: string,
): Promise<{ success: boolean; error?: string }> {
  const ctx = await requireCompanyContext();
  const res = await removeSignerFromDocumentService(ctx, documentId, signerId);
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${documentId}`);
  return { success: true };
}

export async function signAsContractorOneClickAction(
  input: unknown,
): Promise<{ success: boolean; documentCompleted?: boolean; error?: string }> {
  const parsed = contractorOneClickSignSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Verifique nome e CPF antes de assinar.",
    };
  }

  const [ctx, session, hdrs] = await Promise.all([requireCompanyContext(), auth(), headers()]);
  const forwarded = hdrs.get("x-forwarded-for");
  const ipAddress = forwarded ? forwarded.split(",")[0]?.trim() ?? null : hdrs.get("x-real-ip");
  const userAgent = hdrs.get("user-agent")?.slice(0, 500) ?? null;

  const res = await signAsCompanyRepresentativeService(ctx, parsed.data, {
    actorLabel: session?.user?.name || session?.user?.email || null,
    ipAddress,
    userAgent,
  });

  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${parsed.data.documentId}`);
  revalidatePath("/contracts/documents");
  revalidatePath("/contracts");
  return { success: true, documentCompleted: res.documentCompleted };
}
