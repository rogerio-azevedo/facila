"use server";

import { revalidatePath } from "next/cache";
import { ReceitaRejectionError } from "open-nfse";

import {
  cancelServiceInvoiceSchema,
  emitServiceInvoiceSchema,
  type EmitServiceInvoiceFormState,
} from "@/schemas/service-invoices";
import { formatReceitaRejectionError } from "@/lib/format-receita-rejection";
import {
  cancelServiceInvoice,
  emitServiceInvoiceForAccountReceivable,
  recoverPersistFailedEmission,
} from "@/server/nfse/emit-service-invoice";
import {
  reconcileServiceInvoice,
  type ReconcileServiceInvoiceResult,
} from "@/server/nfse/reconcile-service-invoice";
import { markCuiabaLive } from "@/server/dal/municipalities";

const EMIT_ERROR_MESSAGES: Record<string, string> = {
  "persist-failed":
    "A NFS-e foi autorizada, mas houve falha ao salvar localmente. Use recuperar emissão.",
  "account-not-found": "Conta a receber não encontrada.",
  "account-not-pending":
    "Apenas contas a receber pendentes ou parcialmente pagas podem emitir NFS-e.",
  "nfse-already-issued": "Esta conta já possui NFS-e ativa.",
  "nfse-emission-in-progress":
    "Já existe uma emissão em andamento ou aguardando confirmação na Sefin para esta conta. Use \"Conferir na Sefin\" antes de tentar emitir novamente.",
  "nfse-not-eligible": "Esta conta não está elegível para emissão de NFS-e.",
  "issuer-not-found":
    "Nenhum emissor ativo encontrado. Cadastre ou ative um emissor em Emissores.",
  "issuer-inactive":
    "O emissor selecionado está inativo. Ative-o ou escolha outro em Emissores.",
  "default-issuer-not-configured":
    "Há mais de um emissor ativo. Marque um emissor como padrão em Emissores antes de emitir.",
  "certificate-not-configured": "Configure o certificado digital do emissor antes de emitir.",
  "service-profile-not-found":
    "Nenhuma tributação (serviço) configurada para o emissor. Cadastre em Emissores antes de emitir.",
  "default-service-profile-not-configured":
    "Há mais de uma tributação cadastrada. Marque uma como padrão na página do emissor antes de emitir.",
  "client-not-found": "Cliente da conta a receber não encontrado.",
  "client-document-invalid":
    "CPF/CNPJ do cliente inválido ou não informado. Atualize o cadastro do cliente antes de emitir.",
  "issuer-address-not-found":
    "Endereço principal do emissor não configurado. Atualize o cadastro do emissor.",
  "service-invoice-not-found": "Nota fiscal de serviço não encontrada.",
};

export async function emitServiceInvoiceAction(
  input: unknown,
): Promise<EmitServiceInvoiceFormState> {
  const parsed = emitServiceInvoiceSchema.safeParse(input);

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const result = await emitServiceInvoiceForAccountReceivable(parsed.data);

    revalidatePath("/accounts-receivable");
    revalidatePath(`/accounts-receivable/${parsed.data.accountReceivableId}`);
    revalidatePath("/service-invoices");
    if (result.serviceInvoiceId) {
      revalidatePath(`/service-invoices/${result.serviceInvoiceId}`);
    }

    return {
      success: true,
      serviceInvoiceId: result.serviceInvoiceId,
      retryPending: "retryPending" in result && result.retryPending === true,
      dpsNumber: "dpsNumber" in result ? result.dpsNumber : undefined,
      accessKey: "accessKey" in result ? result.accessKey : undefined,
    };
  } catch (error) {
    if (error instanceof ReceitaRejectionError) {
      return { message: formatReceitaRejectionError(error) };
    }

    if (error instanceof Error) {
      return { message: EMIT_ERROR_MESSAGES[error.message] ?? error.message };
    }

    throw error;
  }
}

export async function recoverServiceInvoiceAction(
  accountReceivableId: string,
): Promise<EmitServiceInvoiceFormState> {
  try {
    const serviceInvoiceId = await recoverPersistFailedEmission(accountReceivableId);

    if (!serviceInvoiceId) {
      return { message: "Nenhuma emissão pendente de recuperação encontrada." };
    }

    revalidatePath("/accounts-receivable");
    revalidatePath(`/accounts-receivable/${accountReceivableId}`);
    revalidatePath("/service-invoices");
    revalidatePath(`/service-invoices/${serviceInvoiceId}`);

    return { success: true, serviceInvoiceId };
  } catch (error) {
    return {
      message: error instanceof Error ? error.message : "Erro ao recuperar emissão",
    };
  }
}

export async function reconcileServiceInvoiceAction(
  serviceInvoiceId: string,
  accountReceivableId?: string,
): Promise<{
  success?: boolean;
  outcome?: ReconcileServiceInvoiceResult["outcome"];
  message: string;
}> {
  try {
    const result = await reconcileServiceInvoice(serviceInvoiceId);

    revalidatePath("/accounts-receivable");
    if (accountReceivableId) {
      revalidatePath(`/accounts-receivable/${accountReceivableId}`);
    }
    revalidatePath("/service-invoices");
    revalidatePath(`/service-invoices/${serviceInvoiceId}`);

    return {
      success: result.outcome === "authorized" || result.outcome === "canceled",
      outcome: result.outcome,
      message: result.message,
    };
  } catch (error) {
    if (error instanceof ReceitaRejectionError) {
      return { message: formatReceitaRejectionError(error) };
    }

    const message = error instanceof Error ? error.message : "Erro ao conferir NFS-e na Sefin.";
    return {
      message: EMIT_ERROR_MESSAGES[message] ?? message,
    };
  }
}

export async function cancelServiceInvoiceAction(input: unknown) {
  const parsed = cancelServiceInvoiceSchema.safeParse(input);

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const cancelRes = await cancelServiceInvoice(parsed.data);
    revalidatePath("/accounts-receivable");
    revalidatePath("/service-invoices");
    revalidatePath(`/service-invoices/${parsed.data.serviceInvoiceId}`);
    return {
      success: true as const,
      message: cancelRes.boletoNotice,
    };
  } catch (error) {
    if (error instanceof ReceitaRejectionError) {
      return { message: formatReceitaRejectionError(error) };
    }

    const message = error instanceof Error ? error.message : "Erro ao cancelar NFS-e.";
    return {
      message:
        message === "cancel-retry-pending"
          ? "Cancelamento pendente de confirmação na Sefin Nacional. A fila automática tentará novamente em instantes."
          : message === "service-invoice-not-cancelable"
            ? "Apenas notas autorizadas com chave de acesso podem ser canceladas."
            : EMIT_ERROR_MESSAGES[message] ?? message,
    };
  }
}

export async function markCuiabaLiveAction() {
  await markCuiabaLive();
}
