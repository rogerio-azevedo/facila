import { NextResponse } from "next/server";

import { loadPublicVerificationByCode } from "@/server/contracts/signature-engine-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const data = await loadPublicVerificationByCode(code);
  if (!data) {
    return NextResponse.json(
      { error: "Nenhum documento encontrado para este código de verificação." },
      { status: 404 },
    );
  }
  return NextResponse.json(data, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
