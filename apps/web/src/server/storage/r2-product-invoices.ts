import "server-only";

import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

import {
  getR2Bucket,
  getR2Client,
  isR2Configured,
  R2_PREFIX,
} from "@/server/storage/r2-client";

export async function uploadProductInvoiceFile(params: {
  companyId: string;
  invoiceOrBatchId: string;
  fileName: string;
  contentType: string;
  body: Buffer | string;
}): Promise<string | null> {
  if (!isR2Configured()) return null;

  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `${R2_PREFIX.productInvoices}/${params.companyId}/${params.invoiceOrBatchId}/${safeName}`;
  const buffer = typeof params.body === "string" ? Buffer.from(params.body, "utf8") : params.body;

  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: buffer,
      ContentType: params.contentType,
    }),
  );

  return key;
}

export async function readProductInvoiceFile(fileKey: string): Promise<Buffer | null> {
  if (!isR2Configured() || !fileKey) return null;

  try {
    const res = await getR2Client().send(
      new GetObjectCommand({
        Bucket: getR2Bucket(),
        Key: fileKey,
      }),
    );
    if (!res.Body) return null;
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes);
  } catch {
    return null;
  }
}
