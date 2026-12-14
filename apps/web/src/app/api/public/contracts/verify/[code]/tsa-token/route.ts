import { NextResponse } from "next/server";

import { getContractDocumentByVerificationCodeInternal } from "@/server/dal/contract-documents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Permite que qualquer auditor, advogado ou parte baixe o token binário RFC 3161 (.tsr)
 * para verificação independente offline (ex.: `openssl ts -verify`).
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const doc = await getContractDocumentByVerificationCodeInternal(code);

  if (!doc || !doc.tsaTokenBase64) {
    return NextResponse.json(
      { error: "Carimbo do tempo RFC 3161 não disponível para este documento." },
      { status: 404 },
    );
  }

  const tokenDer = Buffer.from(doc.tsaTokenBase64, "base64");
  return new NextResponse(new Uint8Array(tokenDer), {
    status: 200,
    headers: {
      "Content-Type": "application/timestamp-reply",
      "Content-Disposition": `attachment; filename="${doc.code}-carimbo-tempo.tsr"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
