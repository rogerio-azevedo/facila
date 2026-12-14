import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";

import {
  currencyToExtensivePtBr,
  formatCurrencyPtBr,
  formatDateExtensivePtBr,
  formatDateShortPtBr,
  type ContractRenderContext,
} from "@/lib/contract-variables";
import { formatDocument } from "@/lib/format-document";
import { BILLING_CYCLE_LABELS } from "@/schemas/contracts";
import { getOrCreateCompanyContractSettingsInternal } from "@/server/dal/company-contract-settings";
import { db } from "@/server/db";
import {
  addresses,
  assetUnits,
  bankAccounts,
  clients,
  companies,
  contractReadjustments,
  contracts,
  contractServicePlans,
  crmAccounts,
  crmContacts,
  crmProposalItems,
  crmProposals,
  issuers,
  salesOrderItems,
  salesOrders,
  serviceOrders,
} from "@/server/db/schema";

const PAYMENT_LABELS: Record<string, string> = {
  pix: "Pix",
  boleto: "Boleto Bancário",
  transfer: "Transferência Bancária",
  cash: "Dinheiro",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  other: "Outro",
};

const OWNERSHIP_LABELS: Record<string, string> = {
  company_stock: "Estoque",
  sold_to_client: "Vendido",
  comodato: "Comodato",
  rented: "Locação",
  client_owned: "Propriedade do cliente",
};

const FREQUENCY_LABELS: Record<string, string> = {
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

const MONTH_NAMES = [
  "",
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function formatAddressLine(addr: {
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  postalCode: string;
} | null | undefined): string {
  if (!addr) return "—";
  const parts = [
    `${addr.street}, ${addr.number}`,
    addr.complement?.trim() || null,
    addr.neighborhood,
    `${addr.city}/${addr.state}`,
    addr.postalCode ? `CEP ${addr.postalCode}` : null,
  ].filter(Boolean);
  return parts.join(", ");
}

function estimateAnnualAmount(amount: number, cycle: string): number {
  switch (cycle) {
    case "monthly":
      return amount * 12;
    case "quarterly":
      return amount * 4;
    case "semiannual":
      return amount * 2;
    case "annual":
    case "one_time":
    default:
      return amount;
  }
}

export async function buildContractRenderContext(params: {
  companyId: string;
  documentCode?: string | null;
  contractId?: string | null;
  clientId?: string | null;
  proposalId?: string | null;
  salesOrderId?: string | null;
  serviceOrderId?: string | null;
  readjustmentId?: string | null;
  customFields?: Record<string, string> | null;
}): Promise<ContractRenderContext> {
  const [company, settings, contractRow, proposalRow, salesOrderRow, serviceOrderRow] =
    await Promise.all([
      db.query.companies.findFirst({ where: eq(companies.id, params.companyId) }),
      getOrCreateCompanyContractSettingsInternal(params.companyId),
      params.contractId
        ? db.query.contracts.findFirst({
            where: and(
              eq(contracts.id, params.contractId),
              eq(contracts.companyId, params.companyId),
              isNull(contracts.archivedAt),
            ),
          })
        : Promise.resolve(undefined),
      params.proposalId
        ? db.query.crmProposals.findFirst({
            where: and(
              eq(crmProposals.id, params.proposalId),
              eq(crmProposals.companyId, params.companyId),
            ),
          })
        : Promise.resolve(undefined),
      params.salesOrderId
        ? db.query.salesOrders.findFirst({
            where: and(
              eq(salesOrders.id, params.salesOrderId),
              eq(salesOrders.companyId, params.companyId),
            ),
          })
        : Promise.resolve(undefined),
      params.serviceOrderId
        ? db.query.serviceOrders.findFirst({
            where: and(
              eq(serviceOrders.id, params.serviceOrderId),
              eq(serviceOrders.companyId, params.companyId),
            ),
          })
        : Promise.resolve(undefined),
    ]);

  const effectiveClientId =
    params.clientId ??
    contractRow?.clientId ??
    salesOrderRow?.clientId ??
    serviceOrderRow?.clientId ??
    null;

  const effectiveIssuerId =
    contractRow?.issuerId ?? salesOrderRow?.issuerId ?? settings.defaultPadesIssuerId ?? null;

  const [
    issuerRow,
    companyAddress,
    clientRow,
    clientAddresses,
    bankAccountRow,
    contractAssets,
    contractPlans,
    readjustmentRows,
    proposalItems,
    salesItems,
    crmAccountRow,
  ] = await Promise.all([
    effectiveIssuerId
      ? db.query.issuers.findFirst({
          where: and(eq(issuers.id, effectiveIssuerId), eq(issuers.companyId, params.companyId)),
        })
      : db.query.issuers.findFirst({
          where: and(eq(issuers.companyId, params.companyId), eq(issuers.isDefault, true)),
        }),
    db.query.addresses.findFirst({
      where: and(eq(addresses.companyId, params.companyId), eq(addresses.ownerType, "company")),
    }),
    effectiveClientId
      ? db.query.clients.findFirst({
          where: and(eq(clients.id, effectiveClientId), eq(clients.companyId, params.companyId)),
        })
      : Promise.resolve(undefined),
    effectiveClientId
      ? db
          .select()
          .from(addresses)
          .where(
            and(
              eq(addresses.companyId, params.companyId),
              eq(addresses.ownerType, "client"),
              eq(addresses.clientOwnerId, effectiveClientId),
            ),
          )
      : Promise.resolve([]),
    contractRow?.bankAccountId
      ? db.query.bankAccounts.findFirst({
          where: and(
            eq(bankAccounts.id, contractRow.bankAccountId),
            eq(bankAccounts.companyId, params.companyId),
          ),
        })
      : Promise.resolve(undefined),
    contractRow
      ? db
          .select()
          .from(assetUnits)
          .where(
            and(
              eq(assetUnits.companyId, params.companyId),
              eq(assetUnits.contractId, contractRow.id),
              isNull(assetUnits.archivedAt),
            ),
          )
      : Promise.resolve([]),
    contractRow
      ? db
          .select()
          .from(contractServicePlans)
          .where(
            and(
              eq(contractServicePlans.companyId, params.companyId),
              eq(contractServicePlans.contractId, contractRow.id),
              eq(contractServicePlans.active, true),
            ),
          )
      : Promise.resolve([]),
    contractRow
      ? db
          .select()
          .from(contractReadjustments)
          .where(
            and(
              eq(contractReadjustments.companyId, params.companyId),
              eq(contractReadjustments.contractId, contractRow.id),
            ),
          )
          .orderBy(desc(contractReadjustments.effectiveDate))
      : Promise.resolve([]),
    proposalRow
      ? db
          .select()
          .from(crmProposalItems)
          .where(
            and(
              eq(crmProposalItems.companyId, params.companyId),
              eq(crmProposalItems.proposalId, proposalRow.id),
            ),
          )
      : Promise.resolve([]),
    salesOrderRow
      ? db
          .select()
          .from(salesOrderItems)
          .where(
            and(
              eq(salesOrderItems.companyId, params.companyId),
              eq(salesOrderItems.salesOrderId, salesOrderRow.id),
            ),
          )
      : Promise.resolve([]),
    effectiveClientId
      ? db.query.crmAccounts.findFirst({
          where: and(
            eq(crmAccounts.companyId, params.companyId),
            eq(crmAccounts.clientId, effectiveClientId),
            isNull(crmAccounts.archivedAt),
          ),
        })
      : Promise.resolve(undefined),
  ]);

  const [issuerAddress, primaryCrmContact] = await Promise.all([
    issuerRow
      ? db.query.addresses.findFirst({
          where: and(
            eq(addresses.companyId, params.companyId),
            eq(addresses.ownerType, "issuer"),
            eq(addresses.issuerOwnerId, issuerRow.id),
          ),
        })
      : Promise.resolve(undefined),
    crmAccountRow
      ? db.query.crmContacts.findFirst({
          where: and(
            eq(crmContacts.companyId, params.companyId),
            eq(crmContacts.accountId, crmAccountRow.id),
            isNull(crmContacts.archivedAt),
          ),
          orderBy: [desc(crmContacts.isPrimary)],
        })
      : Promise.resolve(undefined),
  ]);

  const effectiveCompanyAddr = issuerAddress ?? companyAddress;
  const primaryClientAddr =
    clientAddresses.find((a) => a.isPrimary) ?? clientAddresses[0] ?? undefined;

  const targetReadjustment =
    (params.readjustmentId
      ? readjustmentRows.find((r) => r.id === params.readjustmentId)
      : undefined) ?? readjustmentRows[0];

  const today = new Date();
  const amountNum = contractRow ? Number(contractRow.amount) : 0;
  const origAmountNum = contractRow ? Number(contractRow.originalAmount) : 0;
  const cycleKey = (contractRow?.billingCycle ?? "monthly") as keyof typeof BILLING_CYCLE_LABELS;

  const forumCityUf =
    settings.defaultForumCity && settings.defaultForumState
      ? `${settings.defaultForumCity}/${settings.defaultForumState}`
      : effectiveCompanyAddr
        ? `${effectiveCompanyAddr.city}/${effectiveCompanyAddr.state}`
        : "Comarca da sede da Contratada";

  const bankSummary = bankAccountRow
    ? [
        bankAccountRow.bankName || bankAccountRow.name,
        bankAccountRow.bankCode ? `(${bankAccountRow.bankCode})` : null,
        bankAccountRow.agency
          ? `Ag. ${bankAccountRow.agency}${bankAccountRow.agencyDigit ? `-${bankAccountRow.agencyDigit}` : ""}`
          : null,
        bankAccountRow.accountNumber
          ? `Conta ${bankAccountRow.accountNumber}${bankAccountRow.accountDigit ? `-${bankAccountRow.accountDigit}` : ""}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "—";

  const variables: Record<string, string> = {
    // Emissor / Contratada
    "emissor.razao_social": issuerRow?.legalName || company?.legalName || company?.name || "—",
    "emissor.nome_fantasia": issuerRow?.tradeName || company?.name || "—",
    "emissor.cnpj": (() => {
      const raw = issuerRow?.cnpj || company?.document || "";
      if (!raw) return "—";
      const digits = raw.replace(/\D/g, "");
      return formatDocument(raw, digits.length === 11 ? "individual" : "organization") || "—";
    })(),
    "emissor.ie": issuerRow?.stateRegistration || "Isento",
    "emissor.im": issuerRow?.municipalRegistration || "—",
    "emissor.endereco_completo": formatAddressLine(effectiveCompanyAddr),
    "emissor.cidade_uf": effectiveCompanyAddr
      ? `${effectiveCompanyAddr.city}/${effectiveCompanyAddr.state}`
      : "—",
    "emissor.email": issuerRow?.email || company?.email || "—",
    "emissor.telefone": issuerRow?.phone || company?.phone || "—",
    "empresa.representante_nome": settings.legalRepName || company?.name || "—",
    "empresa.representante_cpf": settings.legalRepCpf
      ? formatDocument(settings.legalRepCpf, "individual")
      : "—",
    "empresa.representante_cargo": settings.legalRepRole || "Representante Legal",

    // Cliente / Contratante
    "cliente.nome": clientRow?.name || "—",
    "cliente.razao_social": clientRow?.legalName || clientRow?.name || "—",
    "cliente.nome_fantasia": clientRow?.tradeName || clientRow?.name || "—",
    "cliente.documento": clientRow?.document
      ? formatDocument(clientRow.document, clientRow.personType)
      : "—",
    "cliente.ie": clientRow?.stateRegistration || "Isento",
    "cliente.im": clientRow?.municipalRegistration || "—",
    "cliente.email": clientRow?.email || clientRow?.financialEmail || "—",
    "cliente.telefone": clientRow?.phone || "—",
    "cliente.endereco_completo": formatAddressLine(primaryClientAddr),
    "cliente.cidade_uf": primaryClientAddr
      ? `${primaryClientAddr.city}/${primaryClientAddr.state}`
      : "—",
    "cliente.cep": primaryClientAddr?.postalCode || "—",
    "cliente.contato_principal_nome": primaryCrmContact?.name || clientRow?.name || "—",
    "cliente.contato_principal_cargo": primaryCrmContact?.roleTitle || "Responsável",

    // Contrato Financeiro
    "contrato.nome": contractRow?.name || "—",
    "contrato.descricao": contractRow?.description || contractRow?.name || "—",
    "contrato.valor": contractRow ? formatCurrencyPtBr(amountNum) : "—",
    "contrato.valor_extenso": contractRow ? currencyToExtensivePtBr(amountNum) : "—",
    "contrato.valor_original": contractRow ? formatCurrencyPtBr(origAmountNum) : "—",
    "contrato.valor_anual_estimado": contractRow
      ? formatCurrencyPtBr(estimateAnnualAmount(amountNum, contractRow.billingCycle))
      : "—",
    "contrato.ciclo": contractRow
      ? (BILLING_CYCLE_LABELS[cycleKey] ?? contractRow.billingCycle)
      : "—",
    "contrato.dia_vencimento": contractRow ? String(contractRow.dueDay) : "—",
    "contrato.forma_pagamento": contractRow
      ? (PAYMENT_LABELS[contractRow.paymentMethod] ?? contractRow.paymentMethod)
      : "—",
    "contrato.data_inicio": formatDateShortPtBr(contractRow?.startDate),
    "contrato.data_fim": contractRow?.endDate
      ? formatDateShortPtBr(contractRow.endDate)
      : "prazo indeterminado",
    "contrato.prazo_meses": contractRow?.termMonths
      ? `${contractRow.termMonths} ${contractRow.termMonths === 1 ? "mês" : "meses"}`
      : "prazo indeterminado",
    "contrato.renovacao_automatica": contractRow?.autoRenew
      ? "renovado automaticamente por períodos iguais e sucessivos"
      : "não sujeito à renovação automática",
    "contrato.indice_reajuste": contractRow?.readjustmentIndex ?? "IPCA",
    "contrato.mes_reajuste": contractRow?.readjustmentMonth
      ? (MONTH_NAMES[contractRow.readjustmentMonth] ?? String(contractRow.readjustmentMonth))
      : "aniversário contratual",
    "contrato.multa_condicoes": contractRow?.hasPenalty
      ? (contractRow.penaltyTerms ?? "Conforme cláusula rescisória acordada entre as partes.")
      : "",
    "contrato.banco_dados": bankSummary,

    // Comercial
    "proposta.codigo": proposalRow?.code ?? "—",
    "proposta.titulo": proposalRow?.title ?? "—",
    "proposta.total_avulso": proposalRow
      ? formatCurrencyPtBr(proposalRow.totalOneTimeAmount)
      : "—",
    "proposta.total_mrr": proposalRow ? formatCurrencyPtBr(proposalRow.totalMrrAmount) : "—",
    "proposta.parcelas": proposalRow ? `${proposalRow.installmentsCount}x` : "—",
    "proposta.prazo_entrega": proposalRow?.deliveryTerms ?? "—",
    "proposta.garantia": proposalRow?.warrantyTerms ?? "—",
    "proposta.escopo": proposalRow?.scopeSummary ?? "—",
    "pedido.numero": salesOrderRow ? `Pedido #${salesOrderRow.orderNumber}` : "—",
    "pedido.total": salesOrderRow ? formatCurrencyPtBr(salesOrderRow.totalOrderAmount) : "—",
    "os.codigo": serviceOrderRow?.code ?? "—",
    "reajuste.valor_anterior": targetReadjustment
      ? formatCurrencyPtBr(targetReadjustment.previousAmount)
      : "—",
    "reajuste.novo_valor": targetReadjustment
      ? formatCurrencyPtBr(targetReadjustment.newAmount)
      : "—",
    "reajuste.percentual": targetReadjustment
      ? `${Number(targetReadjustment.percentApplied).toFixed(2).replace(".", ",")}%`
      : "—",
    "reajuste.indice": targetReadjustment?.indexUsed ?? "—",
    "reajuste.data_vigencia": formatDateShortPtBr(targetReadjustment?.effectiveDate),

    // Documento & Datas
    "documento.codigo": params.documentCode || "RASCUNHO",
    "data.hoje": new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "America/Sao_Paulo",
    }).format(today),
    "data.hoje_extenso": formatDateExtensivePtBr(today),
    "foro.cidade_uf": forumCityUf,
  };

  // Campos personalizados do template (`custom.<key>`)
  for (const [k, v] of Object.entries(params.customFields ?? {})) {
    const cleanKey = k.startsWith("custom.") ? k : `custom.${k}`;
    variables[cleanKey] = v;
  }

  const flags: Record<string, boolean> = {
    possui_multa: Boolean(contractRow?.hasPenalty),
    possui_ativos: contractAssets.length > 0,
    possui_planos_preventivos: contractPlans.length > 0,
    renovacao_automatica: Boolean(contractRow?.autoRenew),
    cliente_pj: clientRow?.personType === "organization",
    cliente_pf: clientRow?.personType === "individual",
  };

  for (const [k, v] of Object.entries(params.customFields ?? {})) {
    const cleanKey = k.startsWith("custom.") ? k : `custom.${k}`;
    flags[cleanKey] = Boolean(v?.trim());
  }

  return {
    variables,
    flags,
    tables: {
      "tabela.ativos_comodato": {
        headers: ["Equipamento", "Marca / Modelo", "Nº de Série", "Regime"],
        rows: contractAssets.map((a) => [
          a.name,
          [a.brand, a.modelName].filter(Boolean).join(" ") || "—",
          a.serialNumber || a.imeiOrMac || "—",
          OWNERSHIP_LABELS[a.ownershipType] ?? a.ownershipType,
        ]),
        emptyText: "Nenhum equipamento vinculado em comodato/locação neste contrato.",
      },
      "tabela.planos_preventivos": {
        headers: ["Plano Preventivo", "Frequência", "Dia Base", "Observações"],
        rows: contractPlans.map((p) => [
          p.name,
          FREQUENCY_LABELS[p.frequency] ?? p.frequency,
          `Dia ${p.dayOfMonth}`,
          p.notes || "—",
        ]),
        emptyText: "Nenhum plano de manutenção preventiva vinculado.",
      },
      "tabela.itens_proposta": {
        headers: ["Descrição", "Qtd", "Unitário", "Total", "Modalidade"],
        rows: proposalItems.map((i) => [
          i.description,
          `${Number(i.quantity)} ${i.unit}`,
          formatCurrencyPtBr(i.unitPrice),
          formatCurrencyPtBr(i.totalPrice),
          i.billingKind === "recurring" ? "Recorrente" : "Avulso",
        ]),
        emptyText: "Nenhum item de proposta comercial vinculado.",
      },
      "tabela.itens_pedido": {
        headers: ["SKU", "Produto", "Qtd", "Unitário", "Total"],
        rows: salesItems.map((i) => [
          i.sku || "—",
          i.description,
          `${Number(i.quantity)} ${i.unit}`,
          formatCurrencyPtBr(i.unitPrice),
          formatCurrencyPtBr(i.totalPrice),
        ]),
        emptyText: "Nenhum item de pedido de venda vinculado.",
      },
      "tabela.reajustes": {
        headers: ["Vigência", "Índice", "Percentual", "Valor Anterior", "Novo Valor"],
        rows: readjustmentRows.map((r) => [
          formatDateShortPtBr(r.effectiveDate),
          r.indexUsed,
          `${Number(r.percentApplied) >= 0 ? "+" : ""}${Number(r.percentApplied).toFixed(2).replace(".", ",")}%`,
          formatCurrencyPtBr(r.previousAmount),
          formatCurrencyPtBr(r.newAmount),
        ]),
        emptyText: "Nenhum reajuste anterior registrado.",
      },
    },
    company: {
      name: company?.name || "Empresa",
      legalName: issuerRow?.legalName || company?.legalName || null,
      document: issuerRow?.cnpj || company?.document || null,
      email: issuerRow?.email || company?.email || null,
      phone: issuerRow?.phone || company?.phone || null,
      logoUrl: company?.logoUrl || null,
    },
  };
}
