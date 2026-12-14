import { NextResponse } from "next/server";

import {
  contractAiAssistRequestSchema,
  runContractTemplateAiAssistService,
} from "@/server/contracts/contract-ai-service";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await requireCompanyContext();
    const body = (await request.json()) as unknown;
    const parsed = contractAiAssistRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos para o assistente de IA." },
        { status: 400 },
      );
    }

    const res = await runContractTemplateAiAssistService(ctx, parsed.data);
    if (!res.success) {
      return NextResponse.json({ error: res.error }, { status: 400 });
    }
    return NextResponse.json(res.data, { status: 200 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }
    console.error("[contracts/templates/ai-assist]", err);
    return NextResponse.json(
      { error: "Não foi possível consultar o assistente de IA." },
      { status: 500 },
    );
  }
}
