"use client";

import {
  AlertCircleIcon,
  ArrowLeftRightIcon,
  FileSpreadsheetIcon,
  LandmarkIcon,
  SparklesIcon,
  WalletIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createBankTransferAction } from "@/actions/bank-transactions";
import {
  BankAccountsWorkspace,
  type BankAccountCardItem,
} from "@/components/banking/bank-accounts-workspace";
import { BankStatementWorkspace } from "@/components/banking/bank-statement-workspace";
import {
  ReconciliationRulesWorkspace,
  type ReconciliationRuleItem,
} from "@/components/banking/reconciliation-rules-workspace";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format-currency";
import type { BankTransactionStatus } from "@/schemas/bank-transactions";
import type { BankStatementWorkspaceData } from "@/server/banking/reconciliation";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierOption } from "@/server/dal/suppliers";

export type BankingTab = "accounts" | "statement" | "rules";

type BankingWorkspaceProps = {
  activeTab: BankingTab;
  selectedAccountId: string | null;
  filters: {
    status: "all" | BankTransactionStatus;
    from: string;
    to: string;
    q: string;
  };
  accounts: BankAccountCardItem[];
  statementData: BankStatementWorkspaceData | null;
  rules: ReconciliationRuleItem[];
  categories: FinancialCategoryOption[];
  costCenters: CostCenterOption[];
  suppliers: SupplierOption[];
  canManageCredentials: boolean;
};

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BankingWorkspace({
  activeTab,
  selectedAccountId,
  filters,
  accounts,
  statementData,
  rules,
  categories,
  costCenters,
  suppliers,
  canManageCredentials,
}: BankingWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );

  // Transfer dialog
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    fromBankAccountId: "",
    toBankAccountId: "",
    postedAt: todayYmd(),
    amount: "",
    description: "",
  });
  const [transferError, setTransferError] = useState<string | null>(null);

  const activeAccounts = accounts.filter((a) => a.status === "active");
  const totalBalance = activeAccounts.reduce((sum, a) => sum + a.computedBalance, 0);
  const totalUnmatched = accounts.reduce((sum, a) => sum + a.unmatchedCount, 0);
  const interConnectedCount = accounts.filter((a) => a.hasInterCredentials).length;
  const activeRulesCount = rules.filter((r) => r.isActive).length;

  function switchTab(nextTab: BankingTab, extraParams?: Record<string, string>) {
    setFeedback(null);
    const params = new URLSearchParams();
    params.set("tab", nextTab);
    if (nextTab === "statement") {
      const accId = extraParams?.accountId ?? selectedAccountId ?? accounts[0]?.id ?? "";
      if (accId) params.set("accountId", accId);
    }
    if (extraParams) {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v) params.set(k, v);
      }
    }
    router.push(`/banking?${params.toString()}`);
  }

  function openTransferDialog(preselectedFromId?: string) {
    const defaultFrom = preselectedFromId || selectedAccountId || accounts[0]?.id || "";
    const defaultTo = accounts.find((a) => a.id !== defaultFrom)?.id ?? "";
    setTransferForm({
      fromBankAccountId: defaultFrom,
      toBankAccountId: defaultTo,
      postedAt: todayYmd(),
      amount: "",
      description: "",
    });
    setTransferError(null);
    setTransferOpen(true);
  }

  function handleTransferSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTransferError(null);

    startTransition(async () => {
      const result = await createBankTransferAction({
        fromBankAccountId: transferForm.fromBankAccountId,
        toBankAccountId: transferForm.toBankAccountId,
        postedAt: transferForm.postedAt,
        amount: Number(transferForm.amount.replace(",", ".")),
        description: transferForm.description,
      });

      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setTransferError(firstErr ?? "Verifique os dados da transferência.");
        return;
      }

      setTransferOpen(false);
      setFeedback({
        kind: "success",
        text: "Transferência pareada registrada nas duas contas bancárias.",
      });
      router.refresh();
    });
  }

  const firstPendingAccount = accounts.find((a) => a.unmatchedCount > 0) ?? accounts[0] ?? null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Tesouraria e Bancos"
        description="Contas bancárias, integração Banco Inter v3, importação OFX e conciliação inteligente."
        actions={
          accounts.length >= 2 ? (
            <Button size="sm" variant="outline" onClick={() => openTransferDialog()}>
              <ArrowLeftRightIcon className="mr-1.5 size-4" aria-hidden="true" />
              Transferência entre contas
            </Button>
          ) : null
        }
      />

      {/* Resumo de Tesouraria */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Saldo consolidado</p>
              <p
                className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
                  totalBalance < 0 ? "text-destructive" : "text-foreground"
                }`}
              >
                {formatCurrency(totalBalance)}
              </p>
            </div>
            <div className="rounded-lg bg-accent p-2.5 text-primary">
              <WalletIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">Contas ativas</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {activeAccounts.length}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {interConnectedCount > 0
                  ? `${interConnectedCount} integrada(s) ao Inter v3`
                  : "Suporte a OFX e Banco Inter"}
              </p>
            </div>
            <div className="rounded-lg bg-muted p-2.5 text-foreground">
              <LandmarkIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Pendentes de conciliação
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {totalUnmatched}
              </p>
              {totalUnmatched > 0 && firstPendingAccount ? (
                <button
                  type="button"
                  onClick={() =>
                    switchTab("statement", {
                      accountId: firstPendingAccount.id,
                      status: "unmatched",
                    })
                  }
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Revisar pendências agora →
                </button>
              ) : (
                <p className="text-[11px] text-success">Todos os lançamentos em dia</p>
              )}
            </div>
            <div
              className={`rounded-lg p-2.5 ${
                totalUnmatched > 0
                  ? "bg-warning-soft text-warning"
                  : "bg-success-soft text-success"
              }`}
            >
              <AlertCircleIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {feedback ? (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "success"
              ? "border-success/30 bg-success-soft text-success"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          type="button"
          size="sm"
          variant={activeTab === "accounts" ? "default" : "outline"}
          onClick={() => switchTab("accounts")}
        >
          <LandmarkIcon className="mr-1.5 size-4" aria-hidden="true" />
          Contas bancárias ({accounts.length})
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeTab === "statement" ? "default" : "outline"}
          onClick={() => switchTab("statement")}
        >
          <FileSpreadsheetIcon className="mr-1.5 size-4" aria-hidden="true" />
          Extrato &amp; Conciliação
          {totalUnmatched > 0 ? (
            <span className="ml-1.5 rounded-full bg-warning-soft px-1.5 py-0.5 text-[11px] font-semibold text-warning">
              {totalUnmatched}
            </span>
          ) : null}
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeTab === "rules" ? "default" : "outline"}
          onClick={() => switchTab("rules")}
        >
          <SparklesIcon className="mr-1.5 size-4" aria-hidden="true" />
          Regras automáticas ({activeRulesCount})
        </Button>
      </div>

      {/* Conteúdo da aba ativa */}
      {activeTab === "accounts" ? (
        <BankAccountsWorkspace
          accounts={accounts}
          canManageCredentials={canManageCredentials}
          onOpenStatement={(accountId, onlyUnmatched) =>
            switchTab("statement", {
              accountId,
              ...(onlyUnmatched ? { status: "unmatched" } : {}),
            })
          }
          onFeedback={setFeedback}
        />
      ) : activeTab === "statement" ? (
        <BankStatementWorkspace
          key={`${selectedAccountId ?? "none"}:${filters.status}:${filters.from}:${filters.to}:${filters.q}`}
          accounts={accounts.map((a) => ({
            id: a.id,
            name: a.name,
            bankCode: a.bankCode,
            bankName: a.bankName,
            statementSyncStartDate: a.statementSyncStartDate,
            hasInterCredentials: a.hasInterCredentials,
            computedBalance: a.computedBalance,
            unmatchedCount: a.unmatchedCount,
            interLastBalance: a.interLastBalance,
          }))}
          selectedAccountId={selectedAccountId}
          filters={filters}
          transactions={statementData?.transactions ?? []}
          openReceivables={statementData?.openReceivables ?? []}
          openPayables={statementData?.openPayables ?? []}
          openingBalance={statementData?.openingBalance ?? null}
          categories={categories}
          costCenters={costCenters}
          suppliers={suppliers}
          onOpenTransfer={openTransferDialog}
          onFeedback={setFeedback}
        />
      ) : (
        <ReconciliationRulesWorkspace
          rules={rules}
          accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
          categories={categories}
          costCenters={costCenters}
          suppliers={suppliers}
          onFeedback={setFeedback}
        />
      )}

      {/* Modal: Transferência entre Contas */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Transferência entre contas</DialogTitle>
            <DialogDescription>
              Cria automaticamente o lançamento de saída na conta de origem e de entrada na conta
              de destino, já conciliados e sem distorcer o DRE.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleTransferSubmit} className="space-y-4">
            {transferError ? <p className="text-sm text-destructive">{transferError}</p> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="transfer-from">Conta de origem *</Label>
                <Select
                  value={transferForm.fromBankAccountId}
                  onValueChange={(value) =>
                    setTransferForm((f) => ({ ...f, fromBankAccountId: value }))
                  }
                >
                  <SelectTrigger id="transfer-from">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="transfer-to">Conta de destino *</Label>
                <Select
                  value={transferForm.toBankAccountId}
                  onValueChange={(value) =>
                    setTransferForm((f) => ({ ...f, toBankAccountId: value }))
                  }
                >
                  <SelectTrigger id="transfer-to">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="transfer-date">Data *</Label>
                <Input
                  id="transfer-date"
                  type="date"
                  required
                  value={transferForm.postedAt}
                  onChange={(e) => setTransferForm((f) => ({ ...f, postedAt: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="transfer-amount">Valor (R$) *</Label>
                <Input
                  id="transfer-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={transferForm.amount}
                  onChange={(e) => setTransferForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="transfer-desc">Descrição (opcional)</Label>
                <Input
                  id="transfer-desc"
                  value={transferForm.description}
                  onChange={(e) =>
                    setTransferForm((f) => ({ ...f, description: e.target.value }))
                  }
                  placeholder="Ex.: Resgate aplicação / reforço de caixa"
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Registrando..." : "Registrar transferência"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
