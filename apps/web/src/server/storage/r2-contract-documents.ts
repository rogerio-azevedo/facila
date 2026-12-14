import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { decryptBuffer, encryptBuffer } from "@/server/security/certificate-crypto";
import { getR2Bucket, getR2Client, R2_PREFIX } from "@/server/storage/r2-client";

const MAX_EXTERNAL_PDF_BYTES = 20 * 1024 * 1024;
const SIGNED_URL_EXPIRES_IN = 600;

export function buildContractDocumentPdfKey(
  companyId: string,
  documentId: string,
  variant: "original" | "signed",
): string {
  return `${R2_PREFIX.contractDocuments}/${companyId}/${documentId}/${variant}.pdf`;
}

export function buildContractSignatureImageKey(
  companyId: string,
  documentId: string,
  signerId: string,
): string {
  return `${R2_PREFIX.contractDocuments}/${companyId}/${documentId}/signatures/${signerId}.png`;
}

export function buildContractKycEncryptedKey(
  companyId: string,
  documentId: string,
  signerId: string,
  kind: "selfie" | "id_doc",
): string {
  return `${R2_PREFIX.contractDocuments}/${companyId}/${documentId}/kyc/${signerId}_${kind}.enc`;
}

export async function uploadEncryptedContractKycImage(params: {
  key: string;
  plainBuffer: Buffer;
}): Promise<{ key: string; encryptedSize: number }> {
  const encrypted = encryptBuffer(params.plainBuffer);
  await uploadContractDocumentBuffer({
    key: params.key,
    buffer: encrypted,
    contentType: "application/octet-stream",
  });
  return { key: params.key, encryptedSize: encrypted.length };
}

export async function downloadDecryptedContractKycImage(key: string): Promise<Buffer> {
  const encrypted = await downloadContractDocumentBuffer(key);
  return decryptBuffer(encrypted);
}

export async function uploadContractDocumentBuffer(params: {
  key: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ key: string; size: number }> {
  const bucket = getR2Bucket();
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: params.key,
      Body: params.buffer,
      ContentType: params.contentType,
    }),
  );
  return { key: params.key, size: params.buffer.length };
}

export async function downloadContractDocumentBuffer(key: string): Promise<Buffer> {
  const bucket = getR2Bucket();
  const resp = await getR2Client().send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
  if (!resp.Body) {
    throw new Error("contract-document-file-empty");
  }
  const bytes = await resp.Body.transformToByteArray();
  return Buffer.from(bytes);
}

export async function getContractDocumentSignedUrl(key: string): Promise<string> {
  const bucket = getR2Bucket();
  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
    { expiresIn: SIGNED_URL_EXPIRES_IN },
  );
}

export async function deleteContractDocumentObject(key: string): Promise<void> {
  const bucket = getR2Bucket();
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export { MAX_EXTERNAL_PDF_BYTES };
