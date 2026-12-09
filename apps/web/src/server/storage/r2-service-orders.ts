import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import {
  getR2Bucket,
  getR2Client,
  isR2Configured,
  R2_PREFIX,
} from "@/server/storage/r2-client";

const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ["image/", "audio/", "application/pdf"];

export function buildServiceOrderAttachmentKey(
  companyId: string,
  serviceOrderId: string,
  fileName: string,
): string {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
  return `${R2_PREFIX.serviceOrders}/${companyId}/${serviceOrderId}/${Date.now()}_${safe}`;
}

export async function uploadServiceOrderAttachment(params: {
  companyId: string;
  serviceOrderId: string;
  file: File;
}): Promise<{ fileKey: string; fileSize: number; mimeType: string; fileName: string }> {
  if (!isR2Configured()) {
    throw new Error("Storage Cloudflare R2 não está configurado neste ambiente.");
  }
  if (!params.file || params.file.size === 0) {
    throw new Error("Selecione um arquivo válido.");
  }
  if (params.file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error("Arquivo excede o limite máximo de 15 MB.");
  }
  const mime = params.file.type || "application/octet-stream";
  if (!ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))) {
    throw new Error("Formato de arquivo não permitido. Envie imagem, áudio ou PDF.");
  }

  const fileKey = buildServiceOrderAttachmentKey(
    params.companyId,
    params.serviceOrderId,
    params.file.name || "anexo.bin",
  );
  const buffer = Buffer.from(await params.file.arrayBuffer());

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: fileKey,
      Body: buffer,
      ContentType: mime,
    }),
  );

  return {
    fileKey,
    fileSize: params.file.size,
    mimeType: mime,
    fileName: params.file.name || "anexo",
  };
}

export async function getServiceOrderAttachmentSignedUrl(
  fileKey: string,
  expiresIn = 900,
): Promise<string | null> {
  if (!isR2Configured()) return null;
  try {
    return await getSignedUrl(
      getR2Client(),
      new GetObjectCommand({
        Bucket: getR2Bucket(),
        Key: fileKey,
      }),
      { expiresIn },
    );
  } catch {
    return null;
  }
}

export async function deleteServiceOrderAttachmentObject(fileKey: string): Promise<void> {
  if (!isR2Configured()) return;
  try {
    await getR2Client().send(
      new DeleteObjectCommand({
        Bucket: getR2Bucket(),
        Key: fileKey,
      }),
    );
  } catch {
    // Best-effort cleanup
  }
}
