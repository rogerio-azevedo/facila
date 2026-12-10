import type { CompanyRole } from "@facila/shared";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const MOBILE_ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 min
export const MOBILE_REFRESH_TOKEN_TTL_DAYS = 30;

export type MobileAccessTokenPayload = {
  sub: string;
  cid: string;
  sid: string;
  role: CompanyRole;
  iat: number;
  exp: number;
};

function resolveMobileJwtSecret(): string {
  const configured =
    process.env.MOBILE_JWT_SECRET?.trim() || process.env.AUTH_SECRET?.trim();

  if (configured && configured.length >= 16) {
    return configured;
  }

  if (process.env.NODE_ENV !== "production") {
    return "facila-dev-only-mobile-jwt-secret-key";
  }

  throw new Error(
    "MOBILE_JWT_SECRET (ou AUTH_SECRET) não configurado para assinatura de tokens mobile.",
  );
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, "base64").toString("utf8");
}

export function signMobileAccessToken(
  claims: Omit<MobileAccessTokenPayload, "iat" | "exp">,
  nowSeconds = Math.floor(Date.now() / 1000),
  ttlSeconds = MOBILE_ACCESS_TOKEN_TTL_SECONDS,
): string {
  const header = base64UrlEncode(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload: MobileAccessTokenPayload = {
    ...claims,
    iat: nowSeconds,
    exp: nowSeconds + ttlSeconds,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${encodedPayload}`;
  const signature = base64UrlEncode(
    createHmac("sha256", resolveMobileJwtSecret()).update(signingInput).digest(),
  );

  return `${signingInput}.${signature}`;
}

export function verifyMobileAccessToken(
  token: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): MobileAccessTokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [header, encodedPayload, signature] = parts as [string, string, string];
  const signingInput = `${header}.${encodedPayload}`;
  const expectedSig = base64UrlEncode(
    createHmac("sha256", resolveMobileJwtSecret()).update(signingInput).digest(),
  );

  const a = Buffer.from(signature);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlDecode(encodedPayload)) as Partial<MobileAccessTokenPayload>;
    if (
      typeof parsed.sub !== "string" ||
      typeof parsed.cid !== "string" ||
      typeof parsed.sid !== "string" ||
      (parsed.role !== "admin" &&
        parsed.role !== "member" &&
        parsed.role !== "sales" &&
        parsed.role !== "technician") ||
      typeof parsed.exp !== "number" ||
      typeof parsed.iat !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= nowSeconds) {
      return null;
    }

    return parsed as MobileAccessTokenPayload;
  } catch {
    return null;
  }
}

export function generateOpaqueRefreshToken(): string {
  return randomBytes(48).toString("base64url");
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
