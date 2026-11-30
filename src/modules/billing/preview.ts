import "server-only";

import {
  buildDueDateFromContract,
  isContractActiveInCompetenceMonth,
  isContractDueByCycle,
  parseCompetenceMonth,
  type BillingCycle,
} from "@/lib/billing";
import type {
  BatchBillingPreviewStatus,
  BatchBillingWarningCode,
} from "@/schemas/billing-runs";
import { listExistingByContractIdsAndCompetence } from "@/server/dal/accounts-receivable";
import { listPrimaryAddressesByClientIds } from "@/server/dal/addresses";
import { listBankAccountOptions } from "@/server/dal/bank-accounts";
import { listClientsBillingInfoByIds } from "@/server/dal/clients";
import { getCompanyFinanceSettings } from "@/server/dal/company-finance-settings";
import { listActiveContractsForBilling } from "@/server/dal/contracts";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listCompanyIssuerServiceProfileOptions } from "@/server/dal/issuer-service-profiles";
import { listIssuerOptions } from "@/server/dal/issuers";
import { can } from "@/server/policies";

export type BatchBillingPreviewOptions = {
  dueDay?: number;
  onlyBatchEnabledClients?: boolean;
};

export type BatchBillingPreviewItem = {
  contractId: string;
  clientId: string;
  clientName: string;
  contractName: string;
  contractDescription: string | null;
  billingCycle: BillingCycle;
  dueDay: number;
  paymentMethod:
    | "pix"
    | "boleto"
    | "transfer"
    | "cash"
    | "credit_card"
    | "debit_card"
    | "other";
  autoEmitNfse: boolean;
  autoEmitBoleto: boolean;
  issuerId: string | null;
  issuerServiceProfileId: string | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
  amount: string;
  dueDate: Date;
  status: BatchBillingPreviewStatus;
  warnings: BatchBillingWarningCode[];
  existingAccountReceivableId?: string;
  skipReason?: string;
};

export type BatchBillingPreviewResult = {
  competenceDate: Date;
  items: BatchBillingPreviewItem[];
  readyCount: number;
  readyTotalAmount: number;
  warningCount: number;
  availableDueDays: number[];
};

export async function getBatchBillingPreview(
  competenceMonth: string,
  options: BatchBillingPreviewOptions = {},
): Promise<BatchBillingPreviewResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "billing-runs:read")) {
    throw new ForbiddenError();
  }

  const competenceDate = parseCompetenceMonth(competenceMonth);
  const onlyBatchEnabled = options.onlyBatchEnabledClients ?? true;

  const [allContracts, issuers, profiles, bankAccounts, incomeCategories, financeSettings] =
    await Promise.all([
      listActiveContractsForBilling(),
      listIssuerOptions(),
      listCompanyIssuerServiceProfileOptions(),
      listBankAccountOptions(),
      listFinancialCategoryOptions("income"),
      getCompanyFinanceSettings(),
    ]);

  const availableDueDays = [...new Set(allContracts.map((c) => c.dueDay))].sort(
    (a, b) => a - b,
  );

  const contracts = options.dueDay
    ? allContracts.filter((c) => c.dueDay === options.dueDay)
    : allContracts;

  const contractIds = contracts.map((contract) => contract.id);
  const clientIds = [...new Set(contracts.map((contract) => contract.clientId))];

  const [existingRows, clients, primaryAddresses] = await Promise.all([
    listExistingByContractIdsAndCompetence(contractIds, competenceDate),
    listClientsBillingInfoByIds(clientIds),
    listPrimaryAddressesByClientIds(clientIds),
  ]);

  const existingByContractId = new Map(
    existingRows
      .filter((row) => row.contractId)
      .map((row) => [row.contractId!, row.id] as const),
  );
  const clientById = new Map(clients.map((c) => [c.id, c] as const));
  const addressByClientId = new Map(primaryAddresses.map((a) => [a.clientId, a] as const));
  const issuerById = new Map(issuers.map((i) => [i.id, i] as const));
  const defaultIssuer =
    issuers.find((i) => i.isDefault) ?? (issuers.length === 1 ? issuers[0] : undefined);
  const defaultBankAccount =
    bankAccounts.find((b) => b.isDefault) ??
    (bankAccounts.length === 1 ? bankAccounts[0] : undefined);
  const defaultRevenueCategoryId =
    financeSettings.defaultRevenueCategoryId ??
    incomeCategories.find((c) => c.systemRole === "default_service_revenue")?.id ??
    null;

  const defaultProfileByIssuerId = new Map<string, (typeof profiles)[number]>();
  for (const profile of profiles) {
    const current = defaultProfileByIssuerId.get(profile.issuerId);
    if (!current || profile.isDefault) {
      defaultProfileByIssuerId.set(profile.issuerId, profile);
    }
  }
  const profileById = new Map(profiles.map((p) => [p.id, p] as const));

  const items: BatchBillingPreviewItem[] = contracts.map((contract) => {
    const client = clientById.get(contract.clientId);
    const address = addressByClientId.get(contract.clientId);
    const dueDate = buildDueDateFromContract(competenceDate, contract.dueDay);

    const resolvedIssuerId =
      contract.issuerId ?? client?.defaultIssuerId ?? defaultIssuer?.id ?? null;
    const resolvedIssuer = resolvedIssuerId ? issuerById.get(resolvedIssuerId) : undefined;
    const resolvedProfileId =
      contract.issuerServiceProfileId ??
      (resolvedIssuerId ? defaultProfileByIssuerId.get(resolvedIssuerId)?.id ?? null : null);
    const resolvedProfile = resolvedProfileId ? profileById.get(resolvedProfileId) : undefined;
    const resolvedBankAccountId =
      contract.bankAccountId ??
      client?.defaultBankAccountId ??
      resolvedIssuer?.defaultBankAccountId ??
      defaultBankAccount?.id ??
      null;
    const resolvedCategoryId =
      contract.categoryId ??
      resolvedProfile?.defaultCategoryId ??
      defaultRevenueCategoryId ??
      null;

    const warnings: BatchBillingWarningCode[] = [];
    const docDigits = client?.document?.replace(/\D/g, "") ?? "";
    if (docDigits.length !== 11 && docDigits.length !== 14) {
      warnings.push("missing_document");
    }
    if (!address?.codMunicipioIbge) {
      warnings.push("missing_fiscal_address");
    }
    const hasEmail = Boolean(
      client?.financialEmail || (client?.billingEmails?.length ?? 0) > 0 || client?.email,
    );
    if (!hasEmail) {
      warnings.push("missing_billing_email");
    }
    if (contract.autoEmitNfse && !resolvedIssuerId) {
      warnings.push("missing_issuer");
    }
    if (contract.autoEmitBoleto && !resolvedBankAccountId) {
      warnings.push("missing_bank_account");
    }

    const baseItem = {
      contractId: contract.id,
      clientId: contract.clientId,
      clientName: client?.name ?? "-",
      contractName: contract.name,
      contractDescription: contract.description,
      billingCycle: contract.billingCycle,
      dueDay: contract.dueDay,
      paymentMethod: contract.paymentMethod,
      autoEmitNfse: contract.autoEmitNfse,
      autoEmitBoleto: contract.autoEmitBoleto,
      issuerId: resolvedIssuerId,
      issuerServiceProfileId: resolvedProfileId,
      bankAccountId: resolvedBankAccountId,
      categoryId: resolvedCategoryId,
      costCenterId: contract.costCenterId,
      amount: contract.amount,
      dueDate,
      warnings,
    };

    const existingId = existingByContractId.get(contract.id);
    if (existingId) {
      return {
        ...baseItem,
        status: "already_exists" as const,
        existingAccountReceivableId: existingId,
        skipReason: "Já existe título em lote para esta competência",
      };
    }

    if (onlyBatchEnabled && client && !client.batchBillingEnabled) {
      return {
        ...baseItem,
        status: "client_batch_disabled" as const,
        skipReason: "Cliente desabilitado para faturamento em lote",
      };
    }

    if (
      !isContractActiveInCompetenceMonth(
        contract.startDate,
        contract.endDate,
        competenceDate,
        contract.autoRenew,
      )
    ) {
      return {
        ...baseItem,
        status: "out_of_term" as const,
        skipReason: "Contrato fora da vigência neste mês",
      };
    }

    if (!isContractDueByCycle(contract.startDate, contract.billingCycle, competenceDate)) {
      return {
        ...baseItem,
        status: "cycle_not_due" as const,
        skipReason: "Mês fora do ciclo de cobrança do contrato",
      };
    }

    return {
      ...baseItem,
      status: "ready" as const,
    };
  });

  const readyItems = items.filter((item) => item.status === "ready");
  const readyTotalAmount = readyItems.reduce((sum, item) => sum + Number(item.amount), 0);
  const warningCount = readyItems.filter((item) => item.warnings.length > 0).length;

  return {
    competenceDate,
    items,
    readyCount: readyItems.length,
    readyTotalAmount,
    warningCount,
    availableDueDays,
  };
}
