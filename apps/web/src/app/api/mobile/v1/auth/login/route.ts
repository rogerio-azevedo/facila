import type { MobileAuthResponse } from "@facila/shared";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";

import { mobileLoginSchema } from "@/schemas/mobile-sessions";
import { createMobileSessionRecord } from "@/server/dal/mobile-sessions";
import { findUserByEmail } from "@/server/dal/users";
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
    const parsed = mobileLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados de login inválidos." },
        { status: 400 },
      );
    }

    const user = await findUserByEmail(parsed.data.email);
    if (!user || !user.passwordHash) {
      return NextResponse.json(
        { error: "E-mail ou senha incorretos." },
        { status: 401 },
      );
    }

    const validPassword = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json(
        { error: "E-mail ou senha incorretos." },
        { status: 401 },
      );
    }

    const companies = await loadUserMobileCompanies(user.id);
    if (companies.length === 0) {
      return NextResponse.json(
        { error: "Sua conta ainda não está vinculada a nenhuma empresa." },
        { status: 403 },
      );
    }

    const selectedCompany = parsed.data.companyId
      ? companies.find((c) => c.id === parsed.data.companyId)
      : companies[0];

    if (!selectedCompany) {
      return NextResponse.json(
        { error: "Você não tem acesso à empresa selecionada." },
        { status: 403 },
      );
    }

    const refreshToken = generateOpaqueRefreshToken();
    const refreshTokenHash = hashRefreshToken(refreshToken);
    const expiresAt = new Date(
      Date.now() + MOBILE_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    const session = await createMobileSessionRecord({
      userId: user.id,
      companyId: selectedCompany.id,
      deviceName: parsed.data.deviceName ?? null,
      platform: parsed.data.platform,
      appVersion: parsed.data.appVersion ?? null,
      refreshTokenHash,
      expoPushToken: parsed.data.expoPushToken ?? null,
      expiresAt,
    });

    const accessToken = signMobileAccessToken({
      sub: user.id,
      cid: selectedCompany.id,
      sid: session.id,
      role: selectedCompany.role,
    });

    const response: MobileAuthResponse = {
      accessToken,
      refreshToken,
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
      {
        error: error instanceof Error ? error.message : "Erro ao autenticar no aplicativo.",
      },
      { status: 500 },
    );
  }
}
