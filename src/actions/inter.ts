"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import { bankAccounts } from "@/server/db/schema";
import {
  cancelLinkedInterBoletoForAccount,
  generateInterBoletoForReceivable,
} from "@/server/inter/boleto";
import {
  deleteInterCobrancaWebhook,
  registerInterCobrancaWebhook,
  testInterOAuthConnection,
} from "@/server/inter/client";
import {
  getInterRuntimeConfig,
  getInterWebhookUrl,
  removeInterCredentials,
} from "@/server/inter/credentials";
import { syncInterPaidCharges, syncInterStatementAndBalance } from "@/server/inter/sync";
import { can } from "@/server/policies";

export type InterActionResult<T = Record<string, unknown>> = {
  success: boolean;
  message?: string;
  data?: T;
};

export async function testInterConnectionAction(
  bankAccountId: string,
): Promise<InterActionResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:credentials")) {
    throw new ForbiddenError();
  }

  try {
    await testInterOAuthConnection(bankAccountId, ctx.companyId);
    return { success: true, message: "Conexão OAuth2 + mTLS com o Banco Inter validada." };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao conectar ao Banco Inter.",
    };
  }
}

export async function removeInterCredentialsAction(
  bankAccountId: string,
): Promise<InterActionResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:credentials")) {
    throw new ForbiddenError();
  }

  try {
    await removeInterCredentials(ctx.companyId, bankAccountId);
    revalidatePath("/banking");
    return { success: true, message: "Credenciais do Banco Inter removidas." };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao remover credenciais.",
    };
  }
}

export async function registerInterWebhookAction(
  bankAccountId: string,
): Promise<InterActionResult<{ webhookUrl: string }>> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:credentials")) {
    throw new ForbiddenError();
  }

  try {
    const config = await getInterRuntimeConfig(bankAccountId, ctx.companyId);
    const webhookUrl = getInterWebhookUrl({ interWebhookToken: config.webhookToken });
    if (!webhookUrl) {
      return { success: false, message: "Token de webhook ausente. Reenvie as credenciais." };
    }
    if (!webhookUrl.startsWith("https://")) {
      return {
        success: false,
        message: `O Banco Inter exige URL HTTPS pública para webhook (atual: ${webhookUrl}). Configure INTER_WEBHOOK_PUBLIC_URL ou NEXT_PUBLIC_APP_URL.`,
      };
    }

    await registerInterCobrancaWebhook(bankAccountId, webhookUrl, ctx.companyId);

    await db
      .update(bankAccounts)
      .set({ interWebhookRegisteredAt: new Date(), updatedAt: new Date() })
      .where(
        and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, ctx.companyId)),
      );

    revalidatePath("/banking");
    return {
      success: true,
      message: "Webhook de cobrança registrado no Banco Inter.",
      data: { webhookUrl },
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao registrar webhook Inter.",
    };
  }
}

export async function deleteInterWebhookAction(
  bankAccountId: string,
): Promise<InterActionResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:credentials")) {
    throw new ForbiddenError();
  }

  try {
    await deleteInterCobrancaWebhook(bankAccountId, ctx.companyId);
    await db
      .update(bankAccounts)
      .set({ interWebhookRegisteredAt: null, updatedAt: new Date() })
      .where(
        and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, ctx.companyId)),
      );

    revalidatePath("/banking");
    return { success: true, message: "Webhook removido do Banco Inter." };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao remover webhook Inter.",
    };
  }
}

export async function syncInterChargesAction(
  bankAccountId: string,
  days = 7,
): Promise<
  InterActionResult<{
    consulted: number;
    settled: number;
    alreadyPaid: number;
    errors: number;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:manage")) {
    throw new ForbiddenError();
  }

  try {
    const summary = await syncInterPaidCharges({
      companyId: ctx.companyId,
      bankAccountId,
      days,
    });

    revalidatePath("/banking");
    revalidatePath("/accounts-receivable");
    revalidatePath("/dashboard");

    return {
      success: summary.errors === 0,
      message:
        summary.errors > 0
          ? `Sincronização concluída com ${summary.errors} erro(s): ${summary.errorMessages[0] ?? ""}`
          : `${summary.settled} título(s) baixado(s) · ${summary.alreadyPaid} já quitado(s) (${summary.consulted} consultados).`,
      data: {
        consulted: summary.consulted,
        settled: summary.settled,
        alreadyPaid: summary.alreadyPaid,
        errors: summary.errors,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao sincronizar liquidações.",
    };
  }
}

export async function syncInterStatementAction(
  bankAccountId: string,
  days = 15,
): Promise<
  InterActionResult<{
    balance: number;
    fetchedTransactions: number;
    inserted: number;
    skippedDuplicates: number;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:manage")) {
    throw new ForbiddenError();
  }

  try {
    const res = await syncInterStatementAndBalance({
      companyId: ctx.companyId,
      bankAccountId,
      days,
    });

    revalidatePath("/banking");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Saldo atualizado e ${res.inserted} lançamento(s) novo(s) importado(s) (${res.skippedDuplicates} duplicado(s) ignorado(s)).`,
      data: {
        balance: res.balance,
        fetchedTransactions: res.fetchedTransactions,
        inserted: res.inserted,
        skippedDuplicates: res.skippedDuplicates,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao sincronizar extrato Inter.",
    };
  }
}

export async function emitInterBoletoAction(params: {
  accountReceivableId: string;
  bankAccountId?: string | null;
  regenerate?: boolean;
}): Promise<
  InterActionResult<{
    nossoNumero: string;
    linhaDigitavel: string | null;
    pixCopyPaste: string | null;
    chargedAmount: number;
  }>
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:manage")) {
    throw new ForbiddenError();
  }

  try {
    const res = await generateInterBoletoForReceivable({
      companyId: ctx.companyId,
      accountReceivableId: params.accountReceivableId,
      bankAccountId: params.bankAccountId,
      regenerate: params.regenerate,
    });

    revalidatePath("/accounts-receivable");
    revalidatePath(`/accounts-receivable/${params.accountReceivableId}`);
    revalidatePath("/billing");

    return {
      success: true,
      message: `Boleto+Pix Inter emitido (Nosso Número ${res.nossoNumero}).`,
      data: {
        nossoNumero: res.nossoNumero,
        linhaDigitavel: res.linhaDigitavel,
        pixCopyPaste: res.pixCopyPaste,
        chargedAmount: res.chargedAmount,
      },
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao emitir boleto Inter.",
    };
  }
}

export async function cancelInterBoletoAction(
  accountReceivableId: string,
): Promise<InterActionResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "finance:manage")) {
    throw new ForbiddenError();
  }

  try {
    const res = await cancelLinkedInterBoletoForAccount(ctx.companyId, accountReceivableId);
    revalidatePath("/accounts-receivable");
    revalidatePath(`/accounts-receivable/${accountReceivableId}`);

    if (!res.cleared && res.notice) {
      return { success: false, message: res.notice };
    }

    return {
      success: true,
      message: res.cleared
        ? "Cobrança Inter cancelada e dados do boleto limpos."
        : "Nenhum boleto Inter ativo encontrado neste título.",
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : "Falha ao cancelar boleto Inter.",
    };
  }
}
