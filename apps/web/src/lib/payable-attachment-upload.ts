import {
  ALLOWED_PAYABLE_ATTACHMENT_MIMES,
  PAYABLE_ATTACHMENT_MAX_BYTES,
} from "@/lib/attachment-mime";

const ALLOWED_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp"];

export function validatePayableAttachment(file: File): string | null {
  if (!file || file.size === 0) {
    return "Selecione um arquivo válido.";
  }

  if (file.size > PAYABLE_ATTACHMENT_MAX_BYTES) {
    return "O arquivo deve ter no máximo 10 MB.";
  }

  const lowerName = file.name.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const hasAllowedMime = (ALLOWED_PAYABLE_ATTACHMENT_MIMES as readonly string[]).includes(
    file.type,
  );

  if (!hasAllowedExt && !hasAllowedMime) {
    return "Formatos permitidos: PDF, PNG, JPG ou WebP.";
  }

  return null;
}

export async function uploadPayableAttachmentFile(
  accountPayableId: string,
  file: File,
): Promise<void> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`/api/accounts-payable/${accountPayableId}/attachment`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Não foi possível enviar o anexo.");
  }
}

export async function removePayableAttachmentFile(accountPayableId: string): Promise<void> {
  const response = await fetch(`/api/accounts-payable/${accountPayableId}/attachment`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? "Não foi possível remover o anexo.");
  }
}
