import {
  BankingWorkspace,
  type BankingTab,
} from "@/components/banking/banking-workspace";
import type { ReconciliationRuleDirection } from "@/schemas/bank-reconciliation-rules";
import type { BankTransactionStatus } from "@/schemas/bank-transactions";
import { getBankStatementWorkspaceData } from "@/server/banking/reconciliation";
import { listBankAccounts } from "@/server/dal/bank-accounts";
import { listBankReconciliationRules } from "@/server/dal/bank-reconciliation-rules";
import { getBankAccountStatsMap } from "@/server/dal/bank-transactions";
import { listCostCenterOptions } from "@/server/dal/cost-centers";
import { listFinancialCategoryOptions } from "@/server/dal/financial-categories";
import { listSupplierOptions } from "@/server/dal/suppliers";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type BankingPageProps = {
  searchParams: Promise<{
    tab?: string;
    accountId?: string;
    status?: string;
    from?: string;
    to?: string;
    q?: string;
  }>;
};

function parseTab(raw?: string): BankingTab {
  if (raw === "statement" || raw === "rules") return raw;
  return "accounts";
}

function parseStatus(raw?: string): "all" | BankTransactionStatus {
  if (raw === "unmatched" || raw === "matched" || raw === "ignored") return raw;
  return "all";
}

export default async function BankingPage({ searchParams }: BankingPageProps) {
  const ctx = await requireCompanyPagePermission("bank-accounts:read");
  const query = await searchParams;
  const activeTab = parseTab(query.tab);
  const statusFilter = parseStatus(query.status);
  const fromYmd = query.from?.trim() ?? "";
  const toYmd = query.to?.trim() ?? "";
  const searchText = query.q?.trim() ?? "";

  const [accounts, statsMap, categories, costCenters, suppliers, rules] =
    await Promise.all([
      listBankAccounts(),
      getBankAccountStatsMap(),
      listFinancialCategoryOptions(),
      listCostCenterOptions(),
      listSupplierOptions(),
      listBankReconciliationRules(),
    ]);

  const canManageCredentials = can(ctx, "finance:credentials");

  const selectedAccountId =
    accounts.find((a) => a.id === query.accountId)?.id ??
    accounts.find((a) => a.isDefault)?.id ??
    accounts[0]?.id ??
    null;

  const statementData =
    activeTab === "statement" && selectedAccountId
      ? await getBankStatementWorkspaceData({
          bankAccountId: selectedAccountId,
          status: statusFilter,
          fromYmd: fromYmd || undefined,
          toYmd: toYmd || undefined,
          q: searchText || undefined,
        })
      : null;

  return (
    <BankingWorkspace
      activeTab={activeTab}
      selectedAccountId={selectedAccountId}
      filters={{
        status: statusFilter,
        from: fromYmd,
        to: toYmd,
        q: searchText,
      }}
      accounts={accounts.map((acc) => {
        const stats = statsMap[acc.id];
        return {
          id: acc.id,
          name: acc.name,
          accountType: acc.accountType,
          bankCode: acc.bankCode,
          bankName: acc.bankName,
          agency: acc.agency,
          agencyDigit: acc.agencyDigit,
          accountNumber: acc.accountNumber,
          accountDigit: acc.accountDigit,
          lateFeePercent: acc.lateFeePercent,
          dailyInterestPercent: acc.dailyInterestPercent,
          paymentInstructions: acc.paymentInstructions,
          currency: acc.currency,
          isDefault: acc.isDefault,
          status: acc.status,
          statementSyncStartDate: acc.statementSyncStartDate,
          hasInterCredentials: acc.hasInterCredentials,
          interCertFilename: acc.interCertFilename,
          interCredentialsUploadedAt: acc.interCredentialsUploadedAt,
          hasInterWebhook: acc.hasInterWebhook,
          interWebhookRegisteredAt: acc.interWebhookRegisteredAt,
          interLastSyncAt: acc.interLastSyncAt,
          interLastBalance: acc.interLastBalance,
          computedBalance: stats?.balance ?? 0,
          unmatchedCount: stats?.unmatchedCount ?? 0,
        };
      })}
      statementData={statementData}
      rules={rules.map((r) => ({
        id: r.id,
        bankAccountId: r.bankAccountId,
        matchText: r.matchText,
        direction: r.direction as ReconciliationRuleDirection,
        categoryId: r.categoryId,
        costCenterId: r.costCenterId,
        supplierId: r.supplierId,
        autoApply: r.autoApply,
        priority: r.priority,
        isActive: r.isActive,
      }))}
      categories={categories}
      costCenters={costCenters}
      suppliers={suppliers}
      canManageCredentials={canManageCredentials}
    />
  );
}
