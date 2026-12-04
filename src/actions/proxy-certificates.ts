"use server";

import { revalidatePath } from "next/cache";

import { proxyCertificateUpdateSchema } from "@/schemas/proxy-certificates";
import { ForbiddenError } from "@/server/dal/context";
import { updateProxyCertificateMeta } from "@/server/dal/proxy-certificates";

export async function updateProxyCertificateAction(
  id: string,
  input: unknown,
): Promise<{ success?: boolean; message?: string }> {
  const parsed = proxyCertificateUpdateSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Dados do certificado inválidos.";
    return { message: firstIssue };
  }

  try {
    const updated = await updateProxyCertificateMeta(id, parsed.data);
    if (!updated) {
      return { message: "Certificado de procurador não encontrado." };
    }

    revalidatePath("/issuers");
    revalidatePath("/issuers/new");
    return { success: true };
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return {
        message: "Apenas administradores podem gerenciar certificados de procuradores.",
      };
    }
    throw error;
  }
}
