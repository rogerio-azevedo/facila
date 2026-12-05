import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { resolveEffectiveStatementCutoffYmd } from "@/lib/inter-helpers";
import { decodeOfxBuffer, parseOfxStatement } from "@/lib/ofx-parser";
import { ingestStatementWithRules } from "@/server/banking/reconciliation";
import { getBankAccountById } from "@/server/dal/bank-accounts";
import {
  computeStatementFingerprint,
  getOpeningBalanceTransaction,
} from "@/server/dal/bank-transactions";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_OFX_BYTES = 10 * 1024 * 1024; // 10 MB

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "bank-transactions:manage")) {
      return NextResponse.json(
        { error: "Sem permissão para importar extratos bancários." },
        { status: 403 },
      );
    }

    const { id } = await context.params;
    const [account, openingTx] = await Promise.all([
      getBankAccountById(id),
      getOpeningBalanceTransaction(id),
    ]);
    if (!account) {
      return NextResponse.json(
        { error: "Conta bancária não encontrada." },
        { status: 404 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json(
        { error: "Selecione um arquivo OFX (.ofx ou .ofc) válido." },
        { status: 400 },
      );
    }

    if (file.size > MAX_OFX_BYTES) {
      return NextResponse.json(
        { error: "Arquivo OFX excede o limite de 10 MB." },
        { status: 400 },
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const content = decodeOfxBuffer(bytes);
    const parsed = parseOfxStatement(content);

    if (parsed.entries.length === 0) {
      return NextResponse.json(
        {
          error:
            "Nenhum lançamento (<STMTTRN>) foi encontrado no arquivo OFX. Verifique se o extrato foi exportado no padrão OFX.",
        },
        { status: 400 },
      );
    }

    const effectiveCutoffYmd = resolveEffectiveStatementCutoffYmd({
      statementSyncStartDateYmd: account.statementSyncStartDate,
      openingBalanceDateYmd: openingTx ? openingTx.postedAt.toISOString().slice(0, 10) : null,
    });

    const eligibleEntries = effectiveCutoffYmd
      ? parsed.entries.filter((entry) => entry.postedAtYmd >= effectiveCutoffYmd)
      : parsed.entries;
    const skippedBeforeCutoff = parsed.entries.length - eligibleEntries.length;

    const result = await ingestStatementWithRules({
      companyId: ctx.companyId,
      bankAccountId: account.id,
      source: "ofx_import",
      actorUserId: ctx.userId,
      entries: eligibleEntries.map((entry) => ({
        postedAt: new Date(`${entry.postedAtYmd}T00:00:00.000Z`),
        postedAtYmd: entry.postedAtYmd,
        amount: entry.amount,
        description: entry.description,
        documentNumber: entry.documentNumber,
        externalFitId: entry.externalFitId,
        fingerprintHash: computeStatementFingerprint({
          postedAtYmd: entry.postedAtYmd,
          amount: entry.amount,
          description: entry.description,
        }),
      })),
    });

    revalidatePath("/banking");
    revalidatePath("/dashboard");

    return NextResponse.json({
      success: true,
      totalParsed: parsed.entries.length,
      inserted: result.inserted,
      skippedDuplicates: result.skippedDuplicates,
      skippedBeforeCutoff,
      effectiveCutoffYmd,
      autoMatched: result.autoMatched,
      autoCategorized: result.autoCategorized,
      bankId: parsed.bankId,
      accountId: parsed.accountId,
      startDateYmd: parsed.startDateYmd,
      endDateYmd: parsed.endDateYmd,
      ledgerBalance: parsed.ledgerBalance,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
    }
    const message =
      error instanceof Error ? error.message : "Erro ao importar arquivo OFX.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
