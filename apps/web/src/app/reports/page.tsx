import {
  ReportsWorkspace,
  type ReportsTab,
} from "@/components/reports/reports-workspace";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { getAccountantPackPreview } from "@/server/reports/accountant-pack";
import { getCashFlowReport } from "@/server/reports/cash-flow";
import { getDreReport } from "@/server/reports/dre";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type ReportsPageProps = {
  searchParams: Promise<{
    tab?: string;
    basis?: string;
    from?: string;
    to?: string;
    costCenterId?: string;
    month?: string;
  }>;
};

function parseTab(raw?: string): ReportsTab {
  if (raw === "cashflow" || raw === "accountant") return raw;
  return "dre";
}

export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  await requireCompanyPagePermission("reports:read");
  const query = await searchParams;
  const activeTab = parseTab(query.tab);

  const [costCenters, dreReport, cashFlowReport, accountantPreview] =
    await Promise.all([
      listCostCenterOptions(),
      activeTab === "dre"
        ? getDreReport({
            from: query.from,
            to: query.to,
            basis: query.basis === "cash" ? "cash" : "accrual",
            costCenterId: query.costCenterId || null,
          })
        : Promise.resolve(null),
      activeTab === "cashflow"
        ? getCashFlowReport({
            from: query.from,
            to: query.to,
          })
        : Promise.resolve(null),
      activeTab === "accountant"
        ? getAccountantPackPreview(query.month)
        : Promise.resolve(null),
    ]);

  return (
    <ReportsWorkspace
      key={`${activeTab}:${query.basis ?? ""}:${query.from ?? ""}:${query.to ?? ""}:${query.costCenterId ?? ""}:${query.month ?? ""}`}
      activeTab={activeTab}
      dreReport={dreReport}
      cashFlowReport={cashFlowReport}
      accountantPreview={accountantPreview}
      costCenters={costCenters}
    />
  );
}
