import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import {
  computeReceivableNetBoletoAmount,
  isInterBankCode,
  validateInterChargeConstraints,
} from "@/lib/inter-helpers";
import { db } from "@/server/db";
import {
  accountsReceivable,
  addresses,
  bankAccounts,
  clients,
  contracts,
  issuers,
} from "@/server/db/schema";
import { uploadInterBoletoPdf } from "@/server/storage/r2-inter";
import {
  cancelInterCharge,
  createInterCharge,
  getInterChargePdf,
  waitForInterChargeDetails,
  type InterChargeDetails,
  type InterCreateChargeInput,
} from "./client";
import { hasInterCredentials, listConfiguredInterAccounts } from "./credentials";

function buildSeuNumero(accountReceivableId: string): string {
  return accountReceivableId.replace(/-/g, "").slice(0, 15);
}

function isInterDuplicateChargeError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("duplic") ||
    msg.includes("idempot") ||
    msg.includes("já existe") ||
    msg.includes("ja existe")
  );
}

function formatDateYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function clearBoletoFields(accountReceivableId: string): Promise<void> {
  await db
    .update(accountsReceivable)
    .set({
      boletoProvider: null,
      boletoExternalId: null,
      linhaDigitavel: null,
      codigoBarras: null,
      pixCopyPaste: null,
      pixTxid: null,
      boletoPdfKey: null,
      boletoFilename: null,
      boletoGeneratedAt: null,
      updatedAt: new Date(),
    })
    .where(eq(accountsReceivable.id, accountReceivableId));
}

async function tryCancelInterCharge(params: {
  companyId: string;
  bankAccountId: string;
  codigoSolicitacao: string;
  failIfPaid?: boolean;
}): Promise<"canceled" | "already_canceled" | "paid" | "failed"> {
  try {
    await cancelInterCharge(
      params.bankAccountId,
      params.codigoSolicitacao,
      "ACERTOS",
      params.companyId,
    );
    return "canceled";
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error);
    if (msg.includes("paga") || msg.includes("receb") || msg.includes("liquid")) {
      if (params.failIfPaid) {
        throw new Error(
          "Esta cobrança Inter já foi paga ou liquidada. Não é possível regenerar o boleto.",
        );
      }
      return "paid";
    }
    if (msg.includes("cancelad") || msg.includes("baixad") || msg.includes("inexist")) {
      return "already_canceled";
    }
    if (params.failIfPaid) {
      throw new Error(
        `Não foi possível cancelar a cobrança Inter anterior: ${error instanceof Error ? error.message : "erro desconhecido"}`,
      );
    }
    return "failed";
  }
}

async function persistChargeResult(params: {
  companyId: string;
  accountReceivableId: string;
  bankAccountId: string;
  codigoSolicitacao: string;
  details: InterChargeDetails;
  pdfBuffer: Buffer;
  netChargeAmount: number;
}) {
  const nossoNumero =
    params.details.nossoNumero?.trim() || params.codigoSolicitacao.slice(0, 15);
  const uploaded = await uploadInterBoletoPdf({
    companyId: params.companyId,
    accountReceivableId: params.accountReceivableId,
    nossoNumero,
    pdfBuffer: params.pdfBuffer,
  });

  await db
    .update(accountsReceivable)
    .set({
      bankAccountId: params.bankAccountId,
      boletoProvider: "inter",
      nossoNumero,
      boletoExternalId: params.codigoSolicitacao,
      linhaDigitavel: params.details.linhaDigitavel || null,
      codigoBarras: params.details.codigoBarras || null,
      pixCopyPaste: params.details.pixCopyPaste || null,
      pixTxid: params.details.pixTxid || null,
      boletoPdfKey: uploaded.key,
      boletoFilename: uploaded.filename,
      boletoGeneratedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(accountsReceivable.companyId, params.companyId),
        eq(accountsReceivable.id, params.accountReceivableId),
      ),
    );

  return {
    accountReceivableId: params.accountReceivableId,
    provider: "inter" as const,
    nossoNumero,
    boletoExternalId: params.codigoSolicitacao,
    linhaDigitavel:
      params.details.linhaDigitavelFormatted ?? params.details.linhaDigitavel ?? null,
    codigoBarras: params.details.codigoBarras ?? null,
    pixCopyPaste: params.details.pixCopyPaste ?? null,
    pixTxid: params.details.pixTxid ?? null,
    filename: uploaded.filename,
    chargedAmount: params.netChargeAmount,
  };
}

export async function generateInterBoletoForReceivable(params: {
  companyId: string;
  accountReceivableId: string;
  bankAccountId?: string | null;
  regenerate?: boolean;
}) {
  const [row] = await db
    .select({
      receivable: accountsReceivable,
      client: clients,
      contract: contracts,
      issuer: issuers,
    })
    .from(accountsReceivable)
    .innerJoin(clients, eq(accountsReceivable.clientId, clients.id))
    .leftJoin(contracts, eq(accountsReceivable.contractId, contracts.id))
    .leftJoin(issuers, eq(accountsReceivable.issuerId, issuers.id))
    .where(
      and(
        eq(accountsReceivable.companyId, params.companyId),
        eq(accountsReceivable.id, params.accountReceivableId),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .limit(1);

  if (!row) {
    throw new Error("Conta a receber não encontrada.");
  }

  if (row.receivable.status === "paid" || row.receivable.status === "canceled") {
    throw new Error("Não é possível gerar boleto para título já quitado ou cancelado.");
  }

  let bankAccountId =
    params.bankAccountId ??
    row.receivable.bankAccountId ??
    row.contract?.bankAccountId ??
    row.client.defaultBankAccountId ??
    row.issuer?.defaultBankAccountId ??
    null;

  if (!bankAccountId) {
    const configured = await listConfiguredInterAccounts({ companyId: params.companyId });
    const fallback = configured.find((a) => a.isDefault) ?? configured[0];
    bankAccountId = fallback?.id ?? null;
  }

  if (!bankAccountId) {
    throw new Error("Configure ou selecione uma conta do Banco Inter (077) antes de emitir.");
  }

  const [bankAccount] = await db
    .select()
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.companyId, params.companyId),
        eq(bankAccounts.id, bankAccountId),
        isNull(bankAccounts.archivedAt),
      ),
    )
    .limit(1);

  if (!bankAccount || !isInterBankCode(bankAccount.bankCode)) {
    throw new Error("A conta bancária selecionada não é do Banco Inter (077).");
  }

  if (!hasInterCredentials(bankAccount)) {
    throw new Error(
      "Configure as credenciais mTLS do Banco Inter nesta conta bancária antes de emitir boletos.",
    );
  }

  // Valor líquido real abatendo desconto incondicionado e retenções fiscais da NFS-e!
  const netChargeAmount = computeReceivableNetBoletoAmount({
    amount: row.receivable.amount,
    unconditionalDiscount: row.receivable.unconditionalDiscount,
    withheldTotal: row.receivable.withheldTotal,
  });
  const dueDateYmd = formatDateYmd(row.receivable.dueDate);

  const constraintError = validateInterChargeConstraints({
    amount: netChargeAmount,
    dueDateYmd,
  });
  if (constraintError) {
    throw new Error(constraintError);
  }

  const clientDoc = (row.client.document ?? "").replace(/\D/g, "");
  if (clientDoc.length !== 11 && clientDoc.length !== 14) {
    throw new Error("CPF/CNPJ do cliente é obrigatório e precisa ser válido para boleto Inter.");
  }

  const [resolvedAddress] = await db
    .select()
    .from(addresses)
    .where(
      and(
        eq(addresses.companyId, params.companyId),
        eq(addresses.ownerType, "client"),
        eq(addresses.clientOwnerId, row.client.id),
      ),
    )
    .limit(1);

  const cep = (resolvedAddress?.postalCode ?? "").replace(/\D/g, "");
  if (
    !resolvedAddress?.street ||
    !resolvedAddress?.city ||
    !resolvedAddress?.state ||
    cep.length !== 8
  ) {
    throw new Error(
      "Endereço completo do cliente (logradouro, cidade, UF e CEP) é obrigatório para boleto Inter.",
    );
  }

  let existingExternalId = row.receivable.boletoExternalId?.trim() || null;

  if (params.regenerate) {
    if (existingExternalId) {
      await tryCancelInterCharge({
        companyId: params.companyId,
        bankAccountId: bankAccount.id,
        codigoSolicitacao: existingExternalId,
        failIfPaid: true,
      });
    }
    await clearBoletoFields(row.receivable.id);
    existingExternalId = null;
  } else if (existingExternalId) {
    const details = await waitForInterChargeDetails(
      bankAccount.id,
      existingExternalId,
      params.companyId,
    );
    const pdfBuffer = await getInterChargePdf(
      bankAccount.id,
      existingExternalId,
      params.companyId,
    );
    return persistChargeResult({
      companyId: params.companyId,
      accountReceivableId: row.receivable.id,
      bankAccountId: bankAccount.id,
      codigoSolicitacao: existingExternalId,
      details,
      pdfBuffer,
      netChargeAmount,
    });
  }

  const chargePayload: InterCreateChargeInput = {
    seuNumero: buildSeuNumero(row.receivable.id),
    valorNominal: netChargeAmount,
    dataVencimento: dueDateYmd,
    numDiasAgenda: 60,
    formasRecebimento: ["BOLETO", "PIX"],
    pagador: {
      cpfCnpj: clientDoc,
      tipoPessoa: clientDoc.length > 11 ? "JURIDICA" : "FISICA",
      nome: row.client.name.slice(0, 100),
      endereco: resolvedAddress.street.slice(0, 100),
      numero: (resolvedAddress.number?.trim() || "S/N").slice(0, 10),
      ...(resolvedAddress.complement?.trim()
        ? { complemento: resolvedAddress.complement.trim().slice(0, 30) }
        : {}),
      bairro: (resolvedAddress.neighborhood?.trim() || resolvedAddress.city).slice(0, 30),
      cidade: resolvedAddress.city.slice(0, 60),
      uf: resolvedAddress.state.trim().toUpperCase().slice(0, 2),
      cep,
    },
    mensagem: {
      linha1: row.receivable.description.slice(0, 78),
      ...(bankAccount.paymentInstructions?.trim()
        ? { linha2: bankAccount.paymentInstructions.trim().slice(0, 78) }
        : {}),
    },
  };

  const lateFeePercent = Number(bankAccount.lateFeePercent ?? 0);
  const dailyInterestPercent = Number(bankAccount.dailyInterestPercent ?? 0);
  if (lateFeePercent > 0) {
    chargePayload.multa = { codigo: "PERCENTUAL", taxa: lateFeePercent };
  }
  if (dailyInterestPercent > 0) {
    chargePayload.mora = {
      codigo: "TAXAMENSAL",
      taxa: Number((dailyInterestPercent * 30).toFixed(2)),
    };
  }

  let codigoSolicitacao: string;
  try {
    const created = await createInterCharge(
      bankAccount.id,
      chargePayload,
      params.companyId,
    );
    codigoSolicitacao = created.codigoSolicitacao;
  } catch (error) {
    if (isInterDuplicateChargeError(error)) {
      throw new Error(
        "Já existe uma cobrança Inter idêntica emitida recentemente. Aguarde ou utilize o boleto gerado.",
      );
    }
    throw error;
  }

  const details = await waitForInterChargeDetails(
    bankAccount.id,
    codigoSolicitacao,
    params.companyId,
  );
  const pdfBuffer = await getInterChargePdf(
    bankAccount.id,
    codigoSolicitacao,
    params.companyId,
  );

  return persistChargeResult({
    companyId: params.companyId,
    accountReceivableId: row.receivable.id,
    bankAccountId: bankAccount.id,
    codigoSolicitacao,
    details,
    pdfBuffer,
    netChargeAmount,
  });
}

export async function cancelLinkedInterBoletoForAccount(
  companyId: string,
  accountReceivableId: string,
): Promise<{ cleared: boolean; notice?: string }> {
  const [row] = await db
    .select({
      receivable: accountsReceivable,
      bankAccount: bankAccounts,
    })
    .from(accountsReceivable)
    .leftJoin(bankAccounts, eq(accountsReceivable.bankAccountId, bankAccounts.id))
    .where(
      and(
        eq(accountsReceivable.companyId, companyId),
        eq(accountsReceivable.id, accountReceivableId),
        isNull(accountsReceivable.archivedAt),
      ),
    )
    .limit(1);

  if (!row?.receivable.boletoGeneratedAt && !row?.receivable.boletoExternalId) {
    return { cleared: false };
  }

  if (
    row.bankAccount &&
    isInterBankCode(row.bankAccount.bankCode) &&
    row.receivable.boletoExternalId?.trim()
  ) {
    const result = await tryCancelInterCharge({
      companyId,
      bankAccountId: row.bankAccount.id,
      codigoSolicitacao: row.receivable.boletoExternalId.trim(),
      failIfPaid: false,
    });

    if (result === "paid") {
      return {
        cleared: false,
        notice:
          "A cobrança Inter vinculada já consta como paga. Trate o estorno manualmente no banco.",
      };
    }

    if (result === "failed") {
      return {
        cleared: false,
        notice:
          "Não foi possível cancelar a cobrança Inter automaticamente. Verifique no portal do Banco Inter.",
      };
    }
  }

  await clearBoletoFields(row.receivable.id);
  return { cleared: true };
}
