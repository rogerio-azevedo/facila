import "server-only";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { decryptBuffer, encryptBuffer } from "@/server/security/certificate-crypto";
import { getR2Bucket, getR2Client, R2_PREFIX } from "@/server/storage/r2-client";

const DOWNLOAD_URL_EXPIRES_IN = 600;

export function buildInterCertKey(
  companyId: string,
  bankAccountId: string,
  kind: "cert" | "key",
  originalName: string,
): string {
  const safeName = originalName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || kind;
  return `${R2_PREFIX.interCertificates}/${companyId}/${bankAccountId}/${Date.now()}_${kind}_${safeName}.enc`;
}

export function buildBoletoPdfKey(
  companyId: string,
  accountReceivableId: string,
  nossoNumero: string,
): string {
  const safeRef = nossoNumero.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64) || "boleto";
  return `${R2_PREFIX.boletos}/${companyId}/${accountReceivableId}/${Date.now()}_${safeRef}.pdf`;
}

export async function putInterEncryptedFile(key: string, plainBuffer: Buffer): Promise<void> {
  const bucket = getR2Bucket();
  const encrypted = encryptBuffer(plainBuffer);

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: encrypted,
      ContentType: "application/octet-stream",
    }),
  );
}

export async function getInterDecryptedFile(key: string): Promise<Buffer | null> {
  const bucket = getR2Bucket();
  try {
    const res = await getR2Client().send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );

    if (!res.Body) return null;
    const raw = Buffer.from(await res.Body.transformToByteArray());
    const head = raw.subarray(0, 32).toString("ascii");
    if (head.includes("-----BEGIN ")) {
      return raw;
    }
    return decryptBuffer(raw);
  } catch (error) {
    const code = (error as { name?: string })?.name;
    if (code === "NoSuchKey") return null;
    throw error;
  }
}

export async function deleteInterR2File(key: string): Promise<void> {
  const bucket = getR2Bucket();
  await getR2Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );
}

export async function uploadInterBoletoPdf(params: {
  companyId: string;
  accountReceivableId: string;
  nossoNumero: string;
  pdfBuffer: Buffer;
}): Promise<{ key: string; filename: string }> {
  const bucket = getR2Bucket();
  const safeRef = params.nossoNumero.replace(/[^a-zA-Z0-9._-]/g, "_") || "inter";
  const filename = `Boleto_${safeRef}.pdf`;
  const key = buildBoletoPdfKey(
    params.companyId,
    params.accountReceivableId,
    params.nossoNumero,
  );

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: params.pdfBuffer,
      ContentType: "application/pdf",
    }),
  );

  return { key, filename };
}

export async function getBoletoPdfBuffer(key: string): Promise<Buffer | null> {
  const bucket = getR2Bucket();
  try {
    const res = await getR2Client().send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    if (!res.Body) return null;
    return Buffer.from(await res.Body.transformToByteArray());
  } catch (error) {
    const code = (error as { name?: string })?.name;
    if (code === "NoSuchKey") return null;
    throw error;
  }
}

export async function getBoletoPdfDownloadUrl(
  key: string,
  filename?: string | null,
): Promise<string> {
  const bucket = getR2Bucket();
  const safeFilename = (filename ?? "boleto.pdf").replace(/[^a-zA-Z0-9._ -]/g, "_");
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ResponseContentDisposition: `inline; filename="${safeFilename}"`,
  });

  return getSignedUrl(getR2Client(), command, {
    expiresIn: DOWNLOAD_URL_EXPIRES_IN,
  });
}
