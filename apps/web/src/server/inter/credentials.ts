import "server-only";

import { randomBytes } from "node:crypto";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";

import { db } from "@/server/db";
import { bankAccounts } from "@/server/db/schema";
import { decryptSecret, encryptSecret } from "@/server/security/certificate-crypto";
import {
  buildInterCertKey,
  deleteInterR2File,
  getInterDecryptedFile,
  putInterEncryptedFile,
} from "@/server/storage/r2-inter";
import {
  buildInterContaCorrente,
  buildInterWebhookUrl,
  INTER_DEFAULT_BASE_URL,
  INTER_DEFAULT_FULL_SCOPE,
  isInterBankCode,
} from "./constants";

export type InterRuntimeConfig = {
  companyId: string;
  bankAccountId: string;
  clientId: string;
  clientSecret: string;
  cert: Buffer;
  key: Buffer;
  baseUrl: string;
  contaCorrente: string;
  oauthScope: string;
  webhookToken: string;
  dbAccessTokenCiphertext: string | null;
  dbAccessTokenExpiresAt: Date | null;
};

type RuntimeCacheEntry = {
  cacheKey: string;
  config: InterRuntimeConfig;
};

const runtimeCache = new Map<string, RuntimeCacheEntry>();

export function hasInterCredentials(account: {
  interClientId?: string | null;
  interClientSecretCiphertext?: string | null;
  interCertFileKey?: string | null;
  interKeyFileKey?: string | null;
}): boolean {
  return Boolean(
    account.interClientId?.trim() &&
      account.interClientSecretCiphertext?.trim() &&
      account.interCertFileKey?.trim() &&
      account.interKeyFileKey?.trim(),
  );
}

export function getInterWebhookUrl(account: {
  interWebhookToken?: string | null;
}): string | null {
  if (!account.interWebhookToken?.trim()) return null;
  return buildInterWebhookUrl(account.interWebhookToken.trim());
}

export function invalidateInterRuntimeCache(bankAccountId: string): void {
  runtimeCache.delete(bankAccountId);
}

async function getInterBankAccountRaw(bankAccountId: string, companyId?: string) {
  const conditions = [eq(bankAccounts.id, bankAccountId), isNull(bankAccounts.archivedAt)];
  if (companyId) {
    conditions.push(eq(bankAccounts.companyId, companyId));
  }

  const [account] = await db
    .select()
    .from(bankAccounts)
    .where(and(...conditions))
    .limit(1);

  if (!account) {
    throw new Error("Conta bancária não encontrada.");
  }

  if (!isInterBankCode(account.bankCode)) {
    throw new Error(
      "Credenciais Inter só podem ser configuradas em contas do Banco Inter (código 077).",
    );
  }

  return account;
}

export async function listConfiguredInterAccounts(params?: {
  companyId?: string;
  bankAccountId?: string;
}) {
  const conditions = [
    isNull(bankAccounts.archivedAt),
    eq(bankAccounts.status, "active"),
    isNotNull(bankAccounts.interClientId),
    isNotNull(bankAccounts.interClientSecretCiphertext),
    isNotNull(bankAccounts.interCertFileKey),
    isNotNull(bankAccounts.interKeyFileKey),
  ];

  if (params?.companyId) {
    conditions.push(eq(bankAccounts.companyId, params.companyId));
  }
  if (params?.bankAccountId) {
    conditions.push(eq(bankAccounts.id, params.bankAccountId));
  }

  const rows = await db
    .select()
    .from(bankAccounts)
    .where(and(...conditions))
    .orderBy(asc(bankAccounts.name));

  return rows.filter((row) => isInterBankCode(row.bankCode));
}

export async function findBankAccountByInterWebhookToken(token?: string) {
  const clean = token?.trim();
  if (!clean || clean.length < 16) return null;

  const [account] = await db
    .select()
    .from(bankAccounts)
    .where(
      and(isNull(bankAccounts.archivedAt), eq(bankAccounts.interWebhookToken, clean)),
    )
    .limit(1);

  return account ?? null;
}

export async function uploadInterCredentials(params: {
  companyId: string;
  bankAccountId: string;
  clientId: string;
  clientSecret: string;
  certFile: { name: string; buffer: Buffer };
  keyFile: { name: string; buffer: Buffer };
  baseUrl?: string | null;
  oauthScopes?: string | null;
}) {
  const account = await getInterBankAccountRaw(params.bankAccountId, params.companyId);
  const clientId = params.clientId.trim();
  const clientSecret = params.clientSecret.trim();

  if (!clientId || !clientSecret) {
    throw new Error("Client ID e Client Secret são obrigatórios.");
  }
  if (!params.certFile.buffer.length) {
    throw new Error("Arquivo de certificado (.crt) é obrigatório.");
  }
  if (!params.keyFile.buffer.length) {
    throw new Error("Arquivo da chave privada (.key) é obrigatório.");
  }

  const contaCorrente = buildInterContaCorrente(account);
  if (!contaCorrente) {
    throw new Error(
      "Informe número e dígito da conta corrente antes de configurar o Banco Inter.",
    );
  }

  const certKey = buildInterCertKey(
    params.companyId,
    params.bankAccountId,
    "cert",
    params.certFile.name,
  );
  const keyObjectKey = buildInterCertKey(
    params.companyId,
    params.bankAccountId,
    "key",
    params.keyFile.name,
  );

  await Promise.all([
    putInterEncryptedFile(certKey, params.certFile.buffer),
    putInterEncryptedFile(keyObjectKey, params.keyFile.buffer),
  ]);

  const webhookToken = account.interWebhookToken?.trim() || randomBytes(24).toString("hex");

  const [updated] = await db
    .update(bankAccounts)
    .set({
      interClientId: clientId,
      interClientSecretCiphertext: encryptSecret(clientSecret),
      interCertFileKey: certKey,
      interCertFilename: params.certFile.name,
      interKeyFileKey: keyObjectKey,
      interCredentialsUploadedAt: new Date(),
      interWebhookToken: webhookToken,
      interBaseUrl: params.baseUrl?.trim() || null,
      interOauthScopes: params.oauthScopes?.trim() || INTER_DEFAULT_FULL_SCOPE,
      interAccessTokenCiphertext: null,
      interAccessTokenExpiresAt: null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(bankAccounts.companyId, params.companyId),
        eq(bankAccounts.id, params.bankAccountId),
      ),
    )
    .returning();

  if (account.interCertFileKey && account.interCertFileKey !== certKey) {
    await deleteInterR2File(account.interCertFileKey).catch(() => {});
  }
  if (account.interKeyFileKey && account.interKeyFileKey !== keyObjectKey) {
    await deleteInterR2File(account.interKeyFileKey).catch(() => {});
  }

  invalidateInterRuntimeCache(params.bankAccountId);

  return {
    bankAccountId: updated!.id,
    interCertFilename: updated!.interCertFilename,
    interCredentialsUploadedAt: updated!.interCredentialsUploadedAt,
    webhookUrl: getInterWebhookUrl(updated!),
    oauthScopes: updated!.interOauthScopes ?? INTER_DEFAULT_FULL_SCOPE,
  };
}

export async function removeInterCredentials(companyId: string, bankAccountId: string) {
  const account = await getInterBankAccountRaw(bankAccountId, companyId);

  if (account.interCertFileKey) {
    await deleteInterR2File(account.interCertFileKey).catch(() => {});
  }
  if (account.interKeyFileKey) {
    await deleteInterR2File(account.interKeyFileKey).catch(() => {});
  }

  await db
    .update(bankAccounts)
    .set({
      interClientId: null,
      interClientSecretCiphertext: null,
      interCertFileKey: null,
      interCertFilename: null,
      interKeyFileKey: null,
      interCredentialsUploadedAt: null,
      interWebhookToken: null,
      interWebhookRegisteredAt: null,
      interAccessTokenCiphertext: null,
      interAccessTokenExpiresAt: null,
      updatedAt: new Date(),
    })
    .where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.id, bankAccountId)));

  invalidateInterRuntimeCache(bankAccountId);
  return { success: true as const };
}

export async function saveInterCachedOAuthToken(params: {
  bankAccountId: string;
  accessToken: string;
  expiresAt: Date;
}): Promise<void> {
  await db
    .update(bankAccounts)
    .set({
      interAccessTokenCiphertext: encryptSecret(params.accessToken),
      interAccessTokenExpiresAt: params.expiresAt,
    })
    .where(eq(bankAccounts.id, params.bankAccountId));
}

export async function getInterRuntimeConfig(
  bankAccountId: string,
  companyId?: string,
): Promise<InterRuntimeConfig> {
  const account = await getInterBankAccountRaw(bankAccountId, companyId);

  if (!hasInterCredentials(account)) {
    throw new Error("Credenciais Inter não configuradas para esta conta bancária.");
  }

  const cacheKey = `${account.interCredentialsUploadedAt?.toISOString() ?? ""}|${account.interOauthScopes ?? ""}|${account.interBaseUrl ?? ""}`;
  const cached = runtimeCache.get(bankAccountId);
  if (cached && cached.cacheKey === cacheKey) {
    return {
      ...cached.config,
      dbAccessTokenCiphertext: account.interAccessTokenCiphertext,
      dbAccessTokenExpiresAt: account.interAccessTokenExpiresAt,
    };
  }

  const [cert, key] = await Promise.all([
    getInterDecryptedFile(account.interCertFileKey!),
    getInterDecryptedFile(account.interKeyFileKey!),
  ]);

  if (!cert || !key) {
    throw new Error(
      "Arquivos mTLS (.crt/.key) do Banco Inter não encontrados no armazenamento R2.",
    );
  }

  const contaCorrente = buildInterContaCorrente(account);
  if (!contaCorrente) {
    throw new Error("Conta corrente Inter incompleta. Informe número e dígito da conta.");
  }

  const config: InterRuntimeConfig = {
    companyId: account.companyId,
    bankAccountId: account.id,
    clientId: account.interClientId!.trim(),
    clientSecret: decryptSecret(account.interClientSecretCiphertext!),
    cert,
    key,
    baseUrl: (account.interBaseUrl || INTER_DEFAULT_BASE_URL).replace(/\/$/, ""),
    contaCorrente,
    oauthScope: account.interOauthScopes?.trim() || INTER_DEFAULT_FULL_SCOPE,
    webhookToken: account.interWebhookToken?.trim() || "",
    dbAccessTokenCiphertext: account.interAccessTokenCiphertext,
    dbAccessTokenExpiresAt: account.interAccessTokenExpiresAt,
  };

  runtimeCache.set(bankAccountId, { cacheKey, config });
  return config;
}
