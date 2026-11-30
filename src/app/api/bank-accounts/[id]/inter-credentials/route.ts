import { NextResponse } from "next/server";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { uploadInterCredentials } from "@/server/inter/credentials";
import { can } from "@/server/policies";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{ id: string }>;
};

const MAX_CERT_BYTES = 1024 * 1024; // 1 MB

export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "finance:credentials")) {
      return NextResponse.json(
        { error: "Apenas administradores podem configurar credenciais bancárias." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const formData = await request.formData();

    const clientId = String(formData.get("clientId") ?? "").trim();
    const clientSecret = String(formData.get("clientSecret") ?? "").trim();
    const baseUrl = String(formData.get("baseUrl") ?? "").trim() || null;
    const oauthScopes = String(formData.get("oauthScopes") ?? "").trim() || null;
    const certFile = formData.get("certFile");
    const keyFile = formData.get("keyFile");

    if (!(certFile instanceof File) || certFile.size === 0) {
      return NextResponse.json(
        { error: "Certificado mTLS (.crt) é obrigatório." },
        { status: 400 },
      );
    }
    if (!(keyFile instanceof File) || keyFile.size === 0) {
      return NextResponse.json(
        { error: "Chave privada mTLS (.key) é obrigatória." },
        { status: 400 },
      );
    }
    if (certFile.size > MAX_CERT_BYTES || keyFile.size > MAX_CERT_BYTES) {
      return NextResponse.json(
        { error: "Certificado e chave devem ter no máximo 1 MB cada." },
        { status: 400 },
      );
    }

    const [certBuffer, keyBuffer] = await Promise.all([
      certFile.arrayBuffer().then((b) => Buffer.from(b)),
      keyFile.arrayBuffer().then((b) => Buffer.from(b)),
    ]);

    const result = await uploadInterCredentials({
      companyId: ctx.companyId,
      bankAccountId: id,
      clientId,
      clientSecret,
      certFile: { name: certFile.name, buffer: certBuffer },
      keyFile: { name: keyFile.name, buffer: keyBuffer },
      baseUrl,
      oauthScopes,
    });

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    const message =
      error instanceof Error ? error.message : "Erro ao salvar credenciais do Banco Inter.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
