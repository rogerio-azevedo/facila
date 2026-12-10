import type { MobileAuthResponse } from "@facila/shared";
import { NextResponse } from "next/server";

import { mobileRefreshSchema } from "@/schemas/mobile-sessions";
import {
  findActiveMobileSessionByRefreshHash,
  revokeMobileSessionById,
  rotateMobileSessionRecord,
} from "@/server/dal/mobile-sessions";
import { getUserById } from "@/server/dal/users";
import { loadUserMobileCompanies } from "@/server/mobile/auth";
import {
  generateOpaqueRefreshToken,
  hashRefreshToken,
  MOBILE_ACCESS_TOKEN_TTL_SECONDS,
  MOBILE_REFRESH_TOKEN_TTL_DAYS,
  signMobileAccessToken,
} from "@/server/mobile/jwt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = mobileRefreshSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Refresh token inválido." }, { status: 400 });
    }

    const currentHash = hashRefreshToken(parsed.data.refreshToken);
    const session = await findActiveMobileSessionByRefreshHash(currentHash);
    if (!session) {
      return NextResponse.json(
        { error: "Sessão expirada ou revogada. Faça login novamente." },
        { status: 401 },
      );
    }

    const [user, companies] = await Promise.all([
      getUserById(session.userId),
      loadUserMobileCompanies(session.userId),
    ]);

    if (!user || companies.length === 0) {
      await revokeMobileSessionById(session.id, session.userId);
      return NextResponse.json(
        { error: "Acesso suspenso ou indisponível nesta empresa." },
        { status: 403 },
      );
    }

    const targetCompanyId = parsed.data.companyId ?? session.companyId;
    const selectedCompany = companies.find((c) => c.id === targetCompanyId);

    // Nunca realiza fallback silencioso para outra empresa se o acesso à empresa atual foi suspenso/revogado.
    if (!selectedCompany) {
      if (!parsed.data.companyId) {
        await revokeMobileSessionById(session.id, session.userId);
      }
      return NextResponse.json(
        {
          error:
            "Seu acesso à empresa selecionada foi suspenso ou revogado. Escolha outra empresa ativa ao fazer login.",
          code: "COMPANY_ACCESS_REVOKED",
          companies,
        },
        { status: 403 },
      );
    }

    const nextRefreshToken = generateOpaqueRefreshToken();
    const nextRefreshHash = hashRefreshToken(nextRefreshToken);
    const nextExpiresAt = new Date(
      Date.now() + MOBILE_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const rotated = await rotateMobileSessionRecord(session.id, {
      refreshTokenHash: nextRefreshHash,
      companyId: selectedCompany.id,
      deviceName: parsed.data.deviceName ?? undefined,
      appVersion: parsed.data.appVersion ?? undefined,
      expoPushToken: parsed.data.expoPushToken ?? undefined,
      expiresAt: nextExpiresAt,
    });

    if (!rotated) {
      return NextResponse.json({ error: "Sessão encerrada." }, { status: 401 });
    }

    const accessToken = signMobileAccessToken({
      sub: user.id,
      cid: selectedCompany.id,
      sid: rotated.id,
      role: selectedCompany.role,
    });

    const response: MobileAuthResponse = {
      accessToken,
      refreshToken: nextRefreshToken,
      expiresInSeconds: MOBILE_ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      company: selectedCompany,
      companies,
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Falha ao renovar sessão." },
      { status: 500 },
    );
  }
}
