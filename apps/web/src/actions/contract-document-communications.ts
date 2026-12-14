"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/server/auth";
import { remindContractSignerService } from "@/server/contracts/documents-service";
import { requireCompanyContext } from "@/server/dal/context";

export async function remindContractSignerAction(params: {
  documentId: string;
  signerId: string;
  channel: "email" | "whatsapp_link";
}): Promise<{
  success: boolean;
  signingUrl?: string;
  whatsappMessage?: string;
  error?: string;
}> {
  const [ctx, session] = await Promise.all([requireCompanyContext(), auth()]);
  const actorLabel = session?.user?.name || session?.user?.email || null;

  const res = await remindContractSignerService(ctx, params, actorLabel);
  if (!res.success) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/contracts/documents/${params.documentId}`);
  return {
    success: true,
    signingUrl: res.signingUrl,
    whatsappMessage: res.whatsappMessage,
  };
}
