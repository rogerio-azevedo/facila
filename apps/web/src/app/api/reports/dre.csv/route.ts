import { NextResponse } from "next/server";

import { buildDreCsv } from "@/lib/reports-math";
import { ForbiddenError } from "@/server/dal/context";
import { getDreReport } from "@/server/reports/dre";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;
    const basis = searchParams.get("basis") === "cash" ? "cash" : "accrual";
    const costCenterId = searchParams.get("costCenterId") || null;

    const dre = await getDreReport({ from, to, basis, costCenterId });
    const csv = buildDreCsv(dre);
    const filename = `DRE_${basis === "cash" ? "Caixa" : "Competencia"}_${dre.from}_a_${dre.to}.csv`;

    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    const message =
      error instanceof Error ? error.message : "Erro ao exportar DRE em CSV.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
