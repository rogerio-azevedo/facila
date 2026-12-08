import "server-only";

import type { DbTransaction } from "@/server/db";
import { upsertDefaultCategoryLinksForCompanyInternal } from "@/server/dal/company-finance-settings";
import {
  insertFinancialCategoriesForCompanyInternal,
  listActiveCategoriesForCompanyInternal,
  type SeedFinancialCategoryRow,
} from "@/server/dal/financial-categories";

export const DEFAULT_CHART_OF_ACCOUNTS: readonly SeedFinancialCategoryRow[] = [
  {
    code: "1.1",
    name: "Receita de Serviços / Contratos",
    type: "income",
    dreGroup: "gross_revenue",
    systemRole: "default_service_revenue",
  },
  {
    code: "1.2",
    name: "Receita de Serviços Avulsos / Projetos",
    type: "income",
    dreGroup: "gross_revenue",
    systemRole: null,
  },
  {
    code: "2.1",
    name: "Impostos sobre Faturamento (ISS / Simples / PIS / COFINS / IBS / CBS)",
    type: "expense",
    dreGroup: "deductions",
    systemRole: "default_tax_expense",
  },
  {
    code: "2.2",
    name: "Descontos, Abatimentos e Retenções",
    type: "expense",
    dreGroup: "deductions",
    systemRole: null,
  },
  {
    code: "3.1",
    name: "Custos Diretos / Terceiros / Infraestrutura",
    type: "expense",
    dreGroup: "direct_cost",
    systemRole: null,
  },
  {
    code: "4.1",
    name: "Folha de Pagamento e Encargos",
    type: "expense",
    dreGroup: "operating_expense",
    systemRole: null,
  },
  {
    code: "4.2",
    name: "Despesas Administrativas e Aluguel",
    type: "expense",
    dreGroup: "operating_expense",
    systemRole: null,
  },
  {
    code: "4.3",
    name: "Software, Nuvem e Ferramentas",
    type: "expense",
    dreGroup: "operating_expense",
    systemRole: null,
  },
  {
    code: "4.4",
    name: "Marketing e Comercial",
    type: "expense",
    dreGroup: "operating_expense",
    systemRole: null,
  },
  {
    code: "4.5",
    name: "Contabilidade, Jurídico e Consultorias",
    type: "expense",
    dreGroup: "operating_expense",
    systemRole: null,
  },
  {
    code: "5.1",
    name: "Juros e Multas Recebidos",
    type: "income",
    dreGroup: "financial_result",
    systemRole: "default_interest_income",
  },
  {
    code: "5.2",
    name: "Tarifas Bancárias e Boletos",
    type: "expense",
    dreGroup: "financial_result",
    systemRole: "default_bank_fee",
  },
  {
    code: "5.3",
    name: "Juros e Multas Pagos",
    type: "expense",
    dreGroup: "financial_result",
    systemRole: null,
  },
  {
    code: "6.1",
    name: "IRPJ / CSLL",
    type: "expense",
    dreGroup: "taxes",
    systemRole: null,
  },
  {
    code: "7.1",
    name: "Distribuição de Lucros / Pró-labore Sócios",
    type: "expense",
    dreGroup: "distribution",
    systemRole: null,
  },
];

/**
 * Inicializa (de forma idempotente) o Plano de Contas Gerencial Brasileiro
 * e vincula as categorias padrão do sistema em `company_finance_settings`.
 */
export async function seedChartOfAccountsForCompany(
  companyId: string,
  tx?: DbTransaction,
): Promise<{ createdCount: number }> {
  const existing = await listActiveCategoriesForCompanyInternal(companyId, tx);
  const existingSystemRoles = new Set(
    existing.map((row) => row.systemRole).filter((role): role is string => Boolean(role)),
  );
  const existingCodes = new Set(
    existing.map((row) => row.code).filter((code): code is string => Boolean(code)),
  );
  const existingNames = new Set(existing.map((row) => row.name.trim().toLowerCase()));

  const missing = DEFAULT_CHART_OF_ACCOUNTS.filter((template) => {
    if (template.systemRole && existingSystemRoles.has(template.systemRole)) {
      return false;
    }
    if (existingCodes.has(template.code) || existingNames.has(template.name.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const inserted = await insertFinancialCategoriesForCompanyInternal(companyId, missing, tx);
  const allActive = [...existing, ...inserted];

  const byRole = new Map<string, string>();
  for (const row of allActive) {
    if (row.systemRole && !byRole.has(row.systemRole)) {
      byRole.set(row.systemRole, row.id);
    }
  }

  await upsertDefaultCategoryLinksForCompanyInternal(
    companyId,
    {
      defaultRevenueCategoryId: byRole.get("default_service_revenue") ?? null,
      defaultInterestCategoryId: byRole.get("default_interest_income") ?? null,
      defaultBankFeeCategoryId: byRole.get("default_bank_fee") ?? null,
    },
    tx,
  );

  return { createdCount: inserted.length };
}
