import { FinanceSettingsWorkspace } from "@/components/finance/finance-settings-workspace";
import { getCompanyById } from "@/server/dal/companies";
import { getCompanyFinanceSettings } from "@/server/dal/company-finance-settings";
import { listCostCenters } from "@/server/dal/cost-centers";
import { listFinancialCategories } from "@/server/dal/financial-categories";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function FinanceSettingsPage() {
  const ctx = await requireCompanyPagePermission("company-finance-settings:read");

  const [company, categories, costCenters, settings] = await Promise.all([
    getCompanyById(ctx.companyId),
    listFinancialCategories(),
    listCostCenters(),
    getCompanyFinanceSettings(),
  ]);

  return (
    <FinanceSettingsWorkspace
      company={
        company
          ? {
              name: company.name,
              legalName: company.legalName ?? "",
              document: company.document ?? "",
              email: company.email ?? "",
              phone: company.phone ?? "",
              logoUrl: company.logoUrl ?? "",
            }
          : null
      }
      canManageCompany={can(ctx, "companies:manage")}
      categories={categories.map((cat) => ({
        id: cat.id,
        parentId: cat.parentId,
        code: cat.code,
        name: cat.name,
        type: cat.type as "income" | "expense",
        dreGroup: cat.dreGroup as
          | "gross_revenue"
          | "deductions"
          | "direct_cost"
          | "operating_expense"
          | "financial_result"
          | "taxes"
          | "distribution",
        systemRole: cat.systemRole,
      }))}
      costCenters={costCenters.map((cc) => ({
        id: cc.id,
        code: cc.code,
        name: cc.name,
      }))}
      settings={settings}
    />
  );
}
