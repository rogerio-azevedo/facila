import { NextResponse } from "next/server";

import { ForbiddenError } from "@/server/dal/context";
import { buildAccountantPackZip } from "@/server/reports/accountant-pack";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const month = searchParams.get("month");

    const { buffer, filename } = await buildAccountantPackZip(month);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    const message =
      error instanceof Error
        ? error.message
        : "Não foi possível gerar o Pacote do Contador.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
