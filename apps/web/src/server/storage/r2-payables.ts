import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import {
  detectAllowedAttachmentMime,
  PAYABLE_ATTACHMENT_MAX_BYTES,
  type AllowedPayableAttachmentMime,
} from "@/lib/attachment-mime";
import { getR2Bucket, getR2Client, R2_PREFIX } from "@/server/storage/r2-client";

const DOWNLOAD_URL_EXPIRES_IN = 600;

export function buildPayableAttachmentKey(
  companyId: string,
  accountPayableId: string,
  filename: string,
): string {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "anexo";
  return `${R2_PREFIX.payablesAttachments}/${companyId}/${accountPayableId}/${Date.now()}_${safeName}`;
}

export async function uploadPayableAttachment(params: {
  companyId: string;
  accountPayableId: string;
  file: File;
  previousKey?: string | null;
}): Promise<{
  key: string;
  size: number;
  mime: AllowedPayableAttachmentMime;
  filename: string;
}> {
  if (!params.file || params.file.size === 0) {
    throw new Error("file-required");
  }

  if (params.file.size > PAYABLE_ATTACHMENT_MAX_BYTES) {
    throw new Error("file-too-large");
  }

  const buffer = Buffer.from(await params.file.arrayBuffer());
  const detectedMime = detectAllowedAttachmentMime(buffer);

  if (!detectedMime) {
    throw new Error("file-unsupported-type");
  }

  const bucket = getR2Bucket();
  const key = buildPayableAttachmentKey(
    params.companyId,
    params.accountPayableId,
    params.file.name,
  );

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: detectedMime,
    }),
  );

  if (params.previousKey && params.previousKey !== key) {
    try {
      await deletePayableAttachment(params.previousKey);
    } catch {
      // Ignora erro ao remover anexo anterior
    }
  }

  return {
    key,
    size: buffer.length,
    mime: detectedMime,
    filename: params.file.name,
  };
}

export async function deletePayableAttachment(key: string): Promise<void> {
  const bucket = getR2Bucket();
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export async function getPayableAttachmentDownloadUrl(
  key: string,
  filename?: string | null,
): Promise<string> {
  const bucket = getR2Bucket();
  const safeFilename = (filename ?? "comprovante").replace(/[^a-zA-Z0-9._ -]/g, "_");
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `inline; filename="${safeFilename}"`,
  });

  return getSignedUrl(getR2Client(), command, {
    expiresIn: DOWNLOAD_URL_EXPIRES_IN,
  });
}
