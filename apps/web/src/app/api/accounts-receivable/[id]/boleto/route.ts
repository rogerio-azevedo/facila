import { NextResponse } from "next/server";

import { getAccountReceivableById } from "@/server/dal/accounts-receivable";
import { ForbiddenError } from "@/server/dal/context";
import { getBoletoPdfDownloadUrl } from "@/server/storage/r2-inter";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const receivable = await getAccountReceivableById(id);

    if (!receivable) {
      return NextResponse.json({ error: "Conta a receber não encontrada" }, { status: 404 });
    }

    if (!receivable.boletoPdfKey) {
      return NextResponse.json(
        { error: "Nenhum PDF de boleto gerado para este título" },
        { status: 404 },
      );
    }

    const url = await getBoletoPdfDownloadUrl(
      receivable.boletoPdfKey,
      receivable.boletoFilename,
    );
    return NextResponse.redirect(url);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }

    if (
      error instanceof Error &&
      (error.message === "R2 credentials not configured" ||
        error.message === "R2_BUCKET_NAME not configured")
    ) {
      return NextResponse.json({ error: "Armazenamento R2 não configurado" }, { status: 503 });
    }

    throw error;
  }
}
