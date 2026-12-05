import { NextResponse } from "next/server";

import {
  INTER_PAID_STATUSES,
  normalizeInterWebhookEvent,
  type RawInterWebhookEvent,
} from "@/lib/inter-helpers";
import {
  createBankWebhookEventForCompany,
  updateBankWebhookEventForCompany,
} from "@/server/dal/bank-webhook-events";
import { getInterCharge, parseInterChargeDetails } from "@/server/inter/client";
import {
  findBankAccountByInterWebhookToken,
  hasInterCredentials,
} from "@/server/inter/credentials";
import { settleInterCharge } from "@/server/inter/settlement";

export const runtime = "nodejs";
export const maxDuration = 60;

type RouteContext = {
  params: Promise<{ token: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { token } = await context.params;
  const account = await findBankAccountByInterWebhookToken(token);

  if (!account || !hasInterCredentials(account)) {
    return NextResponse.json({ error: "Token de webhook Inter inválido." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const events: RawInterWebhookEvent[] = Array.isArray(body)
    ? (body as RawInterWebhookEvent[])
    : body && typeof body === "object"
      ? [body as RawInterWebhookEvent]
      : [];

  const results: string[] = [];

  for (const rawEvent of events) {
    const normalized = normalizeInterWebhookEvent(rawEvent);
    const externalEventId =
      normalized.codigoSolicitacao?.trim() || normalized.nossoNumero?.trim() || null;

    const logRow = await createBankWebhookEventForCompany({
      companyId: account.companyId,
      bankAccountId: account.id,
      provider: "inter",
      externalEventId,
      payload: rawEvent,
    });

    try {
      if (!externalEventId) {
        await updateBankWebhookEventForCompany(logRow.id, {
          status: "ignored",
          resultDetail: "codigoSolicitacao e nossoNumero ausentes",
        });
        results.push("ignored");
        continue;
      }

      const hasExplicitOrigem = Boolean(
        (rawEvent.origemRecebimento ?? rawEvent.cobranca?.origemRecebimento)?.trim(),
      );
      let situacao = normalized.situacao?.toUpperCase() ?? "";
      let nossoNumero = normalized.nossoNumero;
      let paymentDateYmd = normalized.dataPagamento;
      let receivedAmount = normalized.valorTotalRecebido;
      let paymentMethod = normalized.paymentMethod;

      if (
        normalized.codigoSolicitacao &&
        (!INTER_PAID_STATUSES.has(situacao) ||
          receivedAmount === undefined ||
          !paymentDateYmd)
      ) {
        try {
          const charge = await getInterCharge(
            account.id,
            normalized.codigoSolicitacao,
            account.companyId,
          );
          const details = parseInterChargeDetails(charge);
          situacao = details.situacao?.toUpperCase() || situacao;
          nossoNumero = nossoNumero || details.nossoNumero;
          paymentDateYmd = paymentDateYmd || details.dataSituacao;
          receivedAmount = receivedAmount ?? details.valorTotalRecebido;
          if (!hasExplicitOrigem && details.paymentMethod) {
            paymentMethod = details.paymentMethod;
          }
        } catch {
          // Segue com dados do payload caso consulta complementar falhe
        }
      }

      const outcome = await settleInterCharge({
        companyId: account.companyId,
        bankAccountId: account.id,
        source: "inter_webhook",
        codigoSolicitacao: normalized.codigoSolicitacao,
        situacao,
        paymentDateYmd,
        receivedAmount,
        nossoNumero,
        paymentMethod,
      });

      await updateBankWebhookEventForCompany(logRow.id, {
        status: outcome === "skipped" ? "ignored" : "processed",
        resultDetail: outcome,
      });

      results.push(outcome);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      await updateBankWebhookEventForCompany(logRow.id, {
        status: "failed",
        errorMessage: errMsg.slice(0, 1000),
      });
      results.push("failed");
    }
  }

  if (results.includes("failed")) {
    return NextResponse.json(
      {
        error: "Falha ao processar um ou mais eventos do webhook Inter.",
        received: events.length,
        results,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: events.length, results });
}
