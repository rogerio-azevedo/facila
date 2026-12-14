"use server";

import { revalidatePath } from "next/cache";

import {
  cancelContractDocumentSchema,
  createContractDocumentSchema,
  updateContractDocumentDraftSchema,
} from "@/schemas/contract-documents";
import { auth } from "@/server/auth";
import {
  cancelContractDocumentService,
  createContractDocumentService,
  sendDocumentForSignatureService,
  updateContractDocumentDraftService,
} from "@/server/contracts/documents-service";
import { requireCompanyContext } from "@/server/dal/context";

async function resolveActorLabel(): Promise<string | null> {
  const session = await auth();
  return session?.user?.name || session?.user?.email || null;
}

export async function createContractDocumentAction(input: unknown): Promise<{
  success: boolean;
  documentId?: string;
  code?: string;
  error?: string;
}> {
  const parsed = createContractDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Verifique os dados do documento.",
    };
  }

  const [ctx, actorLabel] = await Promise.all([requireCompanyContext(), resolveActorLabel()]);
  const res = await createContractDocumentService(ctx, parsed.data, actorLabel);
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath("/contracts");
  revalidatePath("/contracts/documents");
  if (res.document.contractId) {
    revalidatePath(`/contracts/${res.document.contractId}`);
  }
  return { success: true, documentId: res.document.id, code: res.document.code };
}

export async function updateContractDocumentDraftAction(
  documentId: string,
  input: unknown,
): Promise<{ success: boolean; error?: string }> {
  const parsed = updateContractDocumentDraftSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
    };
  }

  const [ctx, actorLabel] = await Promise.all([requireCompanyContext(), resolveActorLabel()]);
  const res = await updateContractDocumentDraftService(ctx, documentId, parsed.data, actorLabel);
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${documentId}`);
  revalidatePath("/contracts/documents");
  if (res.document.contractId) {
    revalidatePath(`/contracts/${res.document.contractId}`);
  }
  return { success: true };
}

export async function sendDocumentForSignatureAction(
  documentId: string,
  options?: { sendEmails?: boolean },
): Promise<{
  success: boolean;
  invitedCount?: number;
  emailsSent?: number;
  emailWarning?: string;
  error?: string;
}> {
  const [ctx, actorLabel] = await Promise.all([requireCompanyContext(), resolveActorLabel()]);
  const res = await sendDocumentForSignatureService(
    ctx,
    { documentId, sendEmails: options?.sendEmails ?? true },
    actorLabel,
  );
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${documentId}`);
  revalidatePath("/contracts/documents");
  revalidatePath("/contracts");
  if (res.document.contractId) {
    revalidatePath(`/contracts/${res.document.contractId}`);
  }
  return {
    success: true,
    invitedCount: res.invitedCount,
    emailsSent: res.emailsSent,
    emailWarning: res.emailWarning,
  };
}

export async function cancelContractDocumentAction(
  documentId: string,
  input: unknown,
): Promise<{ success: boolean; error?: string }> {
  const parsed = cancelContractDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.issues[0]?.message ?? "Informe o motivo do cancelamento.",
    };
  }

  const [ctx, actorLabel] = await Promise.all([requireCompanyContext(), resolveActorLabel()]);
  const res = await cancelContractDocumentService(
    ctx,
    { documentId, reason: parsed.data.reason },
    actorLabel,
  );
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${documentId}`);
  revalidatePath("/contracts/documents");
  revalidatePath("/contracts");
  return { success: true };
}
