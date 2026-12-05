"use client";

import {
  ArrowLeftRightIcon,
  BanIcon,
  CheckCircle2Icon,
  FileUpIcon,
  LandmarkIcon,
  Link2Icon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ScaleIcon,
  SearchIcon,
  SparklesIcon,
  Wand2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createManualBankTransactionAction,
  ignoreBankTransactionAction,
  matchBankTransactionAction,
  setOpeningBalanceAction,
  unmatchBankTransactionAction,
  updateBankTransactionCategoryAction,
} from "@/actions/bank-transactions";
import { syncInterStatementAction } from "@/actions/inter";
import {
  ReconciliationRuleDialog,
  type RuleDialogInitialValues,
} from "@/components/banking/reconciliation-rules-workspace";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import {
  bankTransactionSourceLabels,
  bankTransactionStatusLabels,
  type BankTransactionStatus,
} from "@/schemas/bank-transactions";
import type {
  BankStatementRowDTO,
  OpenPayableSelectItem,
  OpenReceivableSelectItem,
} from "@/server/banking/reconciliation";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierOption } from "@/server/dal/suppliers";

export type StatementAccountOption = {
  id: string;
  name: string;
  bankCode: string | null;
  bankName: string | null;
  statementSyncStartDate: string | null;
  hasInterCredentials: boolean;
  computedBalance: number;
  unmatchedCount: number;
  interLastBalance: number | null;
};

type BankStatementWorkspaceProps = {
  accounts: StatementAccountOption[];
  selectedAccountId: string | null;
  filters: {
    status: "all" | BankTransactionStatus;
    from: string;
    to: string;
    q: string;
  };
  transactions: BankStatementRowDTO[];
  openReceivables: OpenReceivableSelectItem[];
  openPayables: OpenPayableSelectItem[];
  openingBalance: { amount: number; postedAtYmd: string } | null;
  categories: FinancialCategoryOption[];
  costCenters: CostCenterOption[];
  suppliers: SupplierOption[];
  onOpenTransfer: (fromAccountId?: string) => void;
  onFeedback: (feedback: { kind: "success" | "error"; text: string }) => void;
};

const NONE_VALUE = "__none__";

function todayYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

export function BankStatementWorkspace({
  accounts,
  selectedAccountId,
  filters,
  transactions,
  openReceivables,
  openPayables,
  openingBalance,
  categories,
  costCenters,
  suppliers,
  onOpenTransfer,
  onFeedback,
}: BankStatementWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  // Filter inputs
  const [fromInput, setFromInput] = useState(filters.from);
  const [toInput, setToInput] = useState(filters.to);
  const [searchInput, setSearchInput] = useState(filters.q);

  // Modals
  const [ofxOpen, setOfxOpen] = useState(false);
  const [ofxFile, setOfxFile] = useState<File | null>(null);
  const [ofxUploading, setOfxUploading] = useState(false);
  const [ofxError, setOfxError] = useState<string | null>(null);

  const [openingOpen, setOpeningOpen] = useState(false);
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingDate, setOpeningDate] = useState("");
  const [openingError, setOpeningError] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    direction: "debit" as "credit" | "debit",
    postedAt: todayYmd(),
    amount: "",
    description: "",
    documentNumber: "",
    categoryId: "",
    costCenterId: "",
    notes: "",
  });
  const [manualError, setManualError] = useState<string | null>(null);

  const [matchingTx, setMatchingTx] = useState<BankStatementRowDTO | null>(null);
  const [matchMode, setMatchMode] = useState<"title" | "category">("title");
  const [matchTargetId, setMatchTargetId] = useState("");
  const [matchCategoryId, setMatchCategoryId] = useState("");
  const [matchCostCenterId, setMatchCostCenterId] = useState("");
  const [matchNotes, setMatchNotes] = useState("");
  const [matchTitleFilter, setMatchTitleFilter] = useState("");
  const [matchError, setMatchError] = useState<string | null>(null);

  const [ruleDialog, setRuleDialog] = useState<{
    open: boolean;
    key: number;
    initial: RuleDialogInitialValues | null;
  }>({ open: false, key: 0, initial: null });

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId) ?? null;
  const effectiveCutoffYmd =
    selectedAccount?.statementSyncStartDate ?? openingBalance?.postedAtYmd ?? null;

  function navigateWithFilters(next: {
    accountId?: string;
    status?: "all" | BankTransactionStatus;
    from?: string;
    to?: string;
    q?: string;
  }) {
    const params = new URLSearchParams();
    params.set("tab", "statement");
    const accId = next.accountId ?? selectedAccountId ?? "";
    if (accId) params.set("accountId", accId);
    const st = next.status ?? filters.status;
    if (st && st !== "all") params.set("status", st);
    const fr = next.from !== undefined ? next.from : fromInput;
    if (fr) params.set("from", fr);
    const to = next.to !== undefined ? next.to : toInput;
    if (to) params.set("to", to);
    const q = next.q !== undefined ? next.q : searchInput;
    if (q.trim()) params.set("q", q.trim());
    router.push(`/banking?${params.toString()}`);
  }

  function handleSyncInter() {
    if (!selectedAccount) return;
    startTransition(async () => {
      const result = await syncInterStatementAction(selectedAccount.id, 30);
      onFeedback({
        kind: result.success ? "success" : "error",
        text: result.message ?? "Sincronização do extrato Inter finalizada.",
      });
      router.refresh();
    });
  }

  async function handleOfxSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount || !ofxFile) {
      setOfxError("Selecione um arquivo .ofx ou .ofc.");
      return;
    }

    setOfxError(null);
    setOfxUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", ofxFile);

      const response = await fetch(`/api/bank-accounts/${selectedAccount.id}/import-ofx`, {
        method: "POST",
        body: formData,
      });
      const data = (await response.json()) as {
        success?: boolean;
        error?: string;
        totalParsed?: number;
        inserted?: number;
        skippedDuplicates?: number;
        skippedBeforeCutoff?: number;
        effectiveCutoffYmd?: string | null;
        autoMatched?: number;
        autoCategorized?: number;
      };

      if (!response.ok || !data.success) {
        setOfxError(data.error ?? "Não foi possível importar o extrato OFX.");
        return;
      }

      setOfxOpen(false);
      setOfxFile(null);
      const parts = [
        `${data.inserted ?? 0} lançamento(s) novo(s) importado(s)`,
        `${data.skippedDuplicates ?? 0} duplicado(s) ignorado(s)`,
      ];
      if ((data.skippedBeforeCutoff ?? 0) > 0) {
        parts.push(
          `${data.skippedBeforeCutoff} anterior(es) ao corte${data.effectiveCutoffYmd ? ` (${formatDate(data.effectiveCutoffYmd)})` : ""} ignorado(s)`,
        );
      }
      if ((data.autoMatched ?? 0) > 0) {
        parts.push(`${data.autoMatched} conciliado(s) automaticamente por regra`);
      } else if ((data.autoCategorized ?? 0) > 0) {
        parts.push(`${data.autoCategorized} pré-categorizado(s)`);
      }
      onFeedback({ kind: "success", text: `OFX importado: ${parts.join(" · ")}.` });
      router.refresh();
    } catch {
      setOfxError("Falha de rede ao enviar o arquivo OFX.");
    } finally {
      setOfxUploading(false);
    }
  }

  function openOpeningBalanceModal() {
    setOpeningAmount(openingBalance ? String(openingBalance.amount) : "0");
    setOpeningDate(openingBalance ? openingBalance.postedAtYmd : todayYmd());
    setOpeningError(null);
    setOpeningOpen(true);
  }

  function handleOpeningSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount) return;
    setOpeningError(null);

    startTransition(async () => {
      const result = await setOpeningBalanceAction({
        bankAccountId: selectedAccount.id,
        postedAt: openingDate,
        amount: Number(openingAmount.replace(",", ".")),
      });
      if (!result.success) {
        const msg =
          result.errors?.form?.[0] ??
          result.errors?.amount?.[0] ??
          result.errors?.postedAt?.[0] ??
          "Erro ao salvar saldo inicial.";
        setOpeningError(msg);
        return;
      }
      setOpeningOpen(false);
      onFeedback({ kind: "success", text: "Saldo inicial atualizado no extrato." });
      router.refresh();
    });
  }

  function openManualModal() {
    setManualForm({
      direction: "debit",
      postedAt: todayYmd(),
      amount: "",
      description: "",
      documentNumber: "",
      categoryId: "",
      costCenterId: "",
      notes: "",
    });
    setManualError(null);
    setManualOpen(true);
  }

  function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedAccount) return;
    setManualError(null);

    const parsedAbs = Math.abs(Number(manualForm.amount.replace(",", ".")));
    if (!Number.isFinite(parsedAbs) || parsedAbs <= 0) {
      setManualError("Informe um valor maior que zero.");
      return;
    }

    const signedAmount = manualForm.direction === "debit" ? -parsedAbs : parsedAbs;

    startTransition(async () => {
      const result = await createManualBankTransactionAction({
        bankAccountId: selectedAccount.id,
        postedAt: manualForm.postedAt,
        amount: signedAmount,
        description: manualForm.description,
        documentNumber: manualForm.documentNumber,
        categoryId: manualForm.categoryId || undefined,
        costCenterId: manualForm.costCenterId || undefined,
        notes: manualForm.notes,
      });

      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setManualError(firstErr ?? "Verifique os dados informados.");
        return;
      }

      setManualOpen(false);
      onFeedback({ kind: "success", text: "Lançamento manual registrado no extrato." });
      router.refresh();
    });
  }

  function handleOneClickMatch(tx: BankStatementRowDTO) {
    const sug = tx.suggestion;
    if (!sug) return;

    setBusyRowId(tx.id);
    startTransition(async () => {
      const payload =
        sug.kind === "receivable"
          ? {
              transactionId: tx.id,
              kind: "receivable" as const,
              accountReceivableId: sug.targetId,
              categoryId: sug.categoryId ?? tx.categoryId ?? undefined,
              costCenterId: sug.costCenterId ?? tx.costCenterId ?? undefined,
            }
          : sug.kind === "payable"
            ? {
                transactionId: tx.id,
                kind: "payable" as const,
                accountPayableId: sug.targetId,
                categoryId: sug.categoryId ?? tx.categoryId ?? undefined,
                costCenterId: sug.costCenterId ?? tx.costCenterId ?? undefined,
              }
            : {
                transactionId: tx.id,
                kind: "category" as const,
                categoryId: sug.categoryId ?? tx.categoryId ?? undefined,
                costCenterId: sug.costCenterId ?? tx.costCenterId ?? undefined,
              };

      if (payload.kind === "category" && !payload.categoryId) {
        setBusyRowId(null);
        openMatchModal(tx, "category");
        return;
      }

      const result = await matchBankTransactionAction(payload);
      setBusyRowId(null);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text:
            result.errors?.form?.join(", ") ?? "Não foi possível conciliar o lançamento.",
        });
        return;
      }

      onFeedback({
        kind: "success",
        text:
          sug.kind === "receivable"
            ? "Entrada conciliada e Conta a Receber baixada!"
            : sug.kind === "payable"
              ? "Saída conciliada e Conta a Pagar baixada!"
              : "Lançamento conciliado pela regra.",
      });
      router.refresh();
    });
  }

  function openMatchModal(tx: BankStatementRowDTO, defaultMode: "title" | "category" = "title") {
    const sug = tx.suggestion;
    const initialMode =
      defaultMode === "category" || sug?.kind === "rule" ? "category" : "title";

    setMatchingTx(tx);
    setMatchMode(initialMode);
    setMatchTargetId(
      sug && (sug.kind === "receivable" || sug.kind === "payable") ? sug.targetId : "",
    );
    setMatchCategoryId(sug?.categoryId ?? tx.categoryId ?? "");
    setMatchCostCenterId(sug?.costCenterId ?? tx.costCenterId ?? "");
    setMatchNotes(tx.notes ?? "");
    setMatchTitleFilter("");
    setMatchError(null);
  }

  function handleMatchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!matchingTx) return;
    setMatchError(null);

    const isCredit = matchingTx.amount > 0;
    const payload =
      matchMode === "title"
        ? isCredit
          ? {
              transactionId: matchingTx.id,
              kind: "receivable" as const,
              accountReceivableId: matchTargetId || undefined,
              categoryId: matchCategoryId || undefined,
              costCenterId: matchCostCenterId || undefined,
              notes: matchNotes || undefined,
            }
          : {
              transactionId: matchingTx.id,
              kind: "payable" as const,
              accountPayableId: matchTargetId || undefined,
              categoryId: matchCategoryId || undefined,
              costCenterId: matchCostCenterId || undefined,
              notes: matchNotes || undefined,
            }
        : {
            transactionId: matchingTx.id,
            kind: "category" as const,
            categoryId: matchCategoryId || undefined,
            costCenterId: matchCostCenterId || undefined,
            notes: matchNotes || undefined,
          };

    startTransition(async () => {
      const result = await matchBankTransactionAction(payload);
      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setMatchError(firstErr ?? "Verifique os campos selecionados.");
        return;
      }

      setMatchingTx(null);
      onFeedback({
        kind: "success",
        text:
          matchMode === "title"
            ? isCredit
              ? "Lançamento conciliado com Conta a Receber."
              : "Lançamento conciliado com Conta a Pagar."
            : "Lançamento conciliado na categoria DRE.",
      });
      router.refresh();
    });
  }

  function handleInlineCategoryChange(tx: BankStatementRowDTO, nextCategoryId: string) {
    const normalized = nextCategoryId === NONE_VALUE ? null : nextCategoryId;
    setBusyRowId(tx.id);
    startTransition(async () => {
      const result = await updateBankTransactionCategoryAction({
        transactionId: tx.id,
        categoryId: normalized,
      });
      setBusyRowId(null);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text: result.error ?? "Erro ao atualizar categoria.",
        });
        return;
      }
      router.refresh();
    });
  }

  function handleIgnore(tx: BankStatementRowDTO) {
    setBusyRowId(tx.id);
    startTransition(async () => {
      const result = await ignoreBankTransactionAction(tx.id);
      setBusyRowId(null);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text: result.error ?? "Não foi possível ignorar o lançamento.",
        });
        return;
      }
      onFeedback({ kind: "success", text: "Lançamento marcado como ignorado." });
      router.refresh();
    });
  }

  function handleUnmatch(tx: BankStatementRowDTO) {
    setBusyRowId(tx.id);
    startTransition(async () => {
      const result = await unmatchBankTransactionAction(tx.id);
      setBusyRowId(null);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text: result.error ?? "Não foi possível desfazer a conciliação.",
        });
        return;
      }
      onFeedback({
        kind: "success",
        text:
          tx.status === "ignored"
            ? "Lançamento restaurado para pendente."
            : "Conciliação desfeita com sucesso.",
      });
      router.refresh();
    });
  }

  function openCreateRuleFromTx(tx: BankStatementRowDTO) {
    setRuleDialog((prev) => ({
      open: true,
      key: prev.key + 1,
      initial: {
        bankAccountId: tx.bankAccountId,
        matchText: tx.description.slice(0, 80),
        direction: tx.amount >= 0 ? "credit" : "debit",
        categoryId: tx.categoryId,
        costCenterId: tx.costCenterId,
        autoApply: true,
        priority: 100,
        isActive: true,
      },
    }));
  }

  if (accounts.length === 0 || !selectedAccount) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12 text-center">
          <LandmarkIcon className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            Cadastre uma conta bancária primeiro
          </p>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            Crie ao menos uma conta bancária na aba Contas bancárias para importar extratos OFX e
            realizar conciliações.
          </p>
        </CardContent>
      </Card>
    );
  }

  const manualCategories = categories.filter((c) =>
    manualForm.direction === "credit" ? c.type === "income" : c.type === "expense",
  );

  const matchingIsCredit = (matchingTx?.amount ?? 0) > 0;
  const matchCategories = categories.filter((c) =>
    matchingIsCredit ? c.type === "income" : c.type === "expense",
  );
  const filteredOpenReceivables = openReceivables.filter((ar) => {
    const term = matchTitleFilter.trim().toLowerCase();
    if (!term) return true;
    return (
      ar.clientName.toLowerCase().includes(term) ||
      ar.description.toLowerCase().includes(term) ||
      (ar.nossoNumero ?? "").toLowerCase().includes(term)
    );
  });
  const filteredOpenPayables = openPayables.filter((ap) => {
    const term = matchTitleFilter.trim().toLowerCase();
    if (!term) return true;
    return (
      (ap.supplierName ?? "").toLowerCase().includes(term) ||
      ap.description.toLowerCase().includes(term) ||
      (ap.documentNumber ?? "").toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-4">
      {/* Barra superior da conta selecionada */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-[240px]">
                <Label htmlFor="statement-account-select" className="sr-only">
                  Conta bancária
                </Label>
                <Select
                  value={selectedAccount.id}
                  onValueChange={(nextId) => navigateWithFilters({ accountId: nextId })}
                >
                  <SelectTrigger id="statement-account-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.name}
                        {acc.unmatchedCount > 0 ? ` (${acc.unmatchedCount} pend.)` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-3 py-1.5 text-xs">
                <div>
                  <span className="text-muted-foreground">Saldo contábil: </span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      selectedAccount.computedBalance < 0
                        ? "text-destructive"
                        : "text-foreground"
                    }`}
                  >
                    {formatCurrency(selectedAccount.computedBalance)}
                  </span>
                </div>
                {selectedAccount.interLastBalance !== null ? (
                  <div className="border-l pl-3">
                    <span className="text-muted-foreground">Saldo Inter: </span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {formatCurrency(selectedAccount.interLastBalance)}
                    </span>
                  </div>
                ) : null}
                {effectiveCutoffYmd ? (
                  <div className="border-l pl-3">
                    <span className="text-muted-foreground">Corte: </span>
                    <span className="font-mono font-medium text-foreground">
                      {formatDate(effectiveCutoffYmd)}
                    </span>
                  </div>
                ) : null}
                {selectedAccount.unmatchedCount > 0 ? (
                  <span className="rounded-full bg-warning-soft px-2 py-0.5 font-medium text-warning">
                    {selectedAccount.unmatchedCount} pendente(s)
                  </span>
                ) : (
                  <span className="rounded-full bg-success-soft px-2 py-0.5 font-medium text-success">
                    Em dia
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setOfxError(null);
                  setOfxFile(null);
                  setOfxOpen(true);
                }}
              >
                <FileUpIcon className="mr-1.5 size-4" aria-hidden="true" />
                Importar OFX
              </Button>
              {selectedAccount.hasInterCredentials ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={handleSyncInter}
                >
                  <RefreshCwIcon
                    className={`mr-1.5 size-4 ${isPending ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Sincronizar Inter
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={openOpeningBalanceModal}>
                <ScaleIcon className="mr-1.5 size-4" aria-hidden="true" />
                Saldo inicial
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={openManualModal}>
                <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
                Lançamento
              </Button>
              {accounts.length >= 2 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onOpenTransfer(selectedAccount.id)}
                >
                  <ArrowLeftRightIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Transferir
                </Button>
              ) : null}
            </div>
          </div>
        </CardHeader>

        {/* Barra de filtros */}
        <CardContent className="border-t pt-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "Todos" },
                  { id: "unmatched", label: "Pendentes" },
                  { id: "matched", label: "Conciliados" },
                  { id: "ignored", label: "Ignorados" },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  size="sm"
                  variant={filters.status === tab.id ? "default" : "outline"}
                  onClick={() => navigateWithFilters({ status: tab.id })}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                navigateWithFilters({ from: fromInput, to: toInput, q: searchInput });
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="stmt-from" className="text-[11px] text-muted-foreground">
                  De
                </Label>
                <Input
                  id="stmt-from"
                  type="date"
                  value={fromInput}
                  onChange={(e) => setFromInput(e.target.value)}
                  className="h-8 w-36 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="stmt-to" className="text-[11px] text-muted-foreground">
                  Até
                </Label>
                <Input
                  id="stmt-to"
                  type="date"
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  className="h-8 w-36 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="stmt-q" className="text-[11px] text-muted-foreground">
                  Buscar histórico
                </Label>
                <div className="relative">
                  <SearchIcon
                    className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    id="stmt-q"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Descrição ou documento..."
                    className="h-8 w-48 pl-8 text-xs"
                  />
                </div>
              </div>
              <Button type="submit" size="sm" variant="secondary" className="h-8">
                Filtrar
              </Button>
              {filters.from || filters.to || filters.q || filters.status !== "all" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8"
                  onClick={() => {
                    setFromInput("");
                    setToInput("");
                    setSearchInput("");
                    navigateWithFilters({ status: "all", from: "", to: "", q: "" });
                  }}
                >
                  Limpar
                </Button>
              ) : null}
            </form>
          </div>
        </CardContent>
      </Card>

      {/* Tabela de Extrato e Conciliação */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Extrato bancário ({transactions.length} lançamento{transactions.length === 1 ? "" : "s"})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
              <FileUpIcon className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">
                Nenhum lançamento encontrado para os filtros selecionados
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Importe um arquivo OFX do seu banco, sincronize com o Banco Inter ou registre o
                saldo inicial e lançamentos manuais.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    setOfxError(null);
                    setOfxFile(null);
                    setOfxOpen(true);
                  }}
                >
                  <FileUpIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Importar arquivo OFX
                </Button>
                <Button size="sm" variant="outline" onClick={openOpeningBalanceModal}>
                  Definir saldo inicial
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-24">Data</TableHead>
                    <TableHead>Descrição / Origem</TableHead>
                    <TableHead className="w-56">Categoria DRE</TableHead>
                    <TableHead className="w-32 text-right">Valor</TableHead>
                    <TableHead className="min-w-[270px]">Conciliação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {transactions.map((tx) => {
                    const isCredit = tx.amount >= 0;
                    const isLockedSystem =
                      tx.source === "opening_balance" || tx.source === "transfer";
                    const rowBusy = isPending && busyRowId === tx.id;
                    const rowCategories = categories.filter((c) =>
                      isCredit ? c.type === "income" : c.type === "expense",
                    );

                    return (
                      <TableRow key={tx.id}>
                        <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                          {formatDate(tx.postedAtYmd)}
                        </TableCell>

                        <TableCell>
                          <div className="max-w-md font-medium text-foreground">
                            {tx.description}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span className="rounded bg-muted px-1.5 py-0.5">
                              {bankTransactionSourceLabels[tx.source]}
                            </span>
                            {tx.documentNumber ? (
                              <span className="font-mono">Doc: {tx.documentNumber}</span>
                            ) : null}
                            {tx.matchedLabel ? (
                              <span className="rounded bg-success-soft px-1.5 py-0.5 font-medium text-success">
                                {tx.matchedLabel}
                              </span>
                            ) : null}
                          </div>
                        </TableCell>

                        <TableCell>
                          {isLockedSystem ? (
                            <span className="text-xs text-muted-foreground">—</span>
                          ) : (
                            <Select
                              value={tx.categoryId ?? NONE_VALUE}
                              disabled={rowBusy}
                              onValueChange={(value) => handleInlineCategoryChange(tx, value)}
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Categorizar..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NONE_VALUE}>Sem categoria</SelectItem>
                                {rowCategories.map((cat) => (
                                  <SelectItem key={cat.id} value={cat.id}>
                                    {cat.code ? `${cat.code} · ${cat.name}` : cat.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </TableCell>

                        <TableCell
                          className={`whitespace-nowrap text-right font-mono text-sm font-semibold tabular-nums ${
                            isCredit ? "text-success" : "text-destructive"
                          }`}
                        >
                          {isCredit ? "+" : ""}
                          {formatCurrency(tx.amount)}
                        </TableCell>

                        <TableCell>
                          {tx.status === "unmatched" ? (
                            <div className="space-y-2">
                              {tx.suggestion ? (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/25 bg-accent/60 px-2.5 py-1.5 text-xs">
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1 font-medium text-foreground">
                                      <SparklesIcon
                                        className="size-3.5 shrink-0 text-primary"
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">{tx.suggestion.reason}</span>
                                    </div>
                                    <p className="truncate text-[11px] text-muted-foreground">
                                      {tx.suggestion.kind === "rule"
                                        ? `Aplicar categoria da regra`
                                        : `${tx.suggestion.label} · ${formatCurrency(tx.suggestion.amount)}`}
                                    </p>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 px-2.5 text-xs"
                                    disabled={rowBusy}
                                    onClick={() => handleOneClickMatch(tx)}
                                  >
                                    Conciliar
                                  </Button>
                                </div>
                              ) : null}

                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  disabled={rowBusy}
                                  onClick={() => openMatchModal(tx)}
                                >
                                  <Link2Icon className="mr-1 size-3" aria-hidden="true" />
                                  Vincular
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs"
                                  disabled={rowBusy}
                                  onClick={() => openCreateRuleFromTx(tx)}
                                >
                                  <Wand2Icon className="mr-1 size-3" aria-hidden="true" />
                                  Regra
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
                                  disabled={rowBusy}
                                  onClick={() => handleIgnore(tx)}
                                >
                                  <BanIcon className="mr-1 size-3" aria-hidden="true" />
                                  Ignorar
                                </Button>
                              </div>
                            </div>
                          ) : tx.status === "matched" ? (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-medium text-success">
                                <CheckCircle2Icon className="size-3.5" aria-hidden="true" />
                                {bankTransactionStatusLabels[tx.status]}
                              </span>
                              {!isLockedSystem ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2 text-xs text-muted-foreground"
                                  disabled={rowBusy}
                                  onClick={() => handleUnmatch(tx)}
                                >
                                  <RotateCcwIcon className="mr-1 size-3" aria-hidden="true" />
                                  Desfazer
                                </Button>
                              ) : null}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                {bankTransactionStatusLabels[tx.status]}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                disabled={rowBusy}
                                onClick={() => handleUnmatch(tx)}
                              >
                                <RotateCcwIcon className="mr-1 size-3" aria-hidden="true" />
                                Restaurar
                              </Button>
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal: Importar OFX */}
      <Dialog open={ofxOpen} onOpenChange={setOfxOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Importar extrato OFX</DialogTitle>
            <DialogDescription>
              Conta destino: <strong>{selectedAccount.name}</strong>. Lançamentos já importados são
              ignorados automaticamente (idempotência por FITID e assinatura) e suas regras ativas
              são aplicadas na importação.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleOfxSubmit} className="space-y-4">
            {ofxError ? <p className="text-sm text-destructive">{ofxError}</p> : null}

            <div className="space-y-1.5">
              <Label htmlFor="ofx-file-input">Arquivo OFX / OFC *</Label>
              <Input
                id="ofx-file-input"
                type="file"
                accept=".ofx,.ofc,application/x-ofx,text/plain"
                required
                onChange={(e) => setOfxFile(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-muted-foreground">
                Compatível com Banco Inter, Itaú, Bradesco, Banco do Brasil, Santander, Caixa,
                Nubank, Sicoob e Sicredi (UTF-8 ou Windows-1252, até 10 MB).
              </p>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={ofxUploading}
                onClick={() => setOfxOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={ofxUploading || !ofxFile}>
                {ofxUploading ? "Importando..." : "Importar extrato"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Saldo Inicial */}
      <Dialog open={openingOpen} onOpenChange={setOpeningOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Saldo inicial da conta</DialogTitle>
            <DialogDescription>
              Informe o saldo de abertura de <strong>{selectedAccount.name}</strong> para que o
              saldo contábil do Facila bata exatamente com o banco.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleOpeningSubmit} className="space-y-4">
            {openingError ? <p className="text-sm text-destructive">{openingError}</p> : null}

            <div className="space-y-1.5">
              <Label htmlFor="opening-date">Data de referência *</Label>
              <Input
                id="opening-date"
                type="date"
                required
                value={openingDate}
                onChange={(e) => setOpeningDate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Se a conta não tiver data de corte própria, a sincronização Inter e o OFX passam a
                ignorar lançamentos anteriores a esta data.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="opening-amount">Valor do saldo inicial (R$) *</Label>
              <Input
                id="opening-amount"
                type="number"
                step="0.01"
                required
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value)}
                placeholder="0.00"
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpeningOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar saldo inicial"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Lançamento Manual */}
      <Dialog open={manualOpen} onOpenChange={setManualOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo lançamento manual</DialogTitle>
            <DialogDescription>
              Registre uma entrada ou saída direta em <strong>{selectedAccount.name}</strong>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleManualSubmit} className="space-y-4">
            {manualError ? <p className="text-sm text-destructive">{manualError}</p> : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="manual-direction">Tipo *</Label>
                <Select
                  value={manualForm.direction}
                  onValueChange={(value: "credit" | "debit") =>
                    setManualForm((f) => ({ ...f, direction: value, categoryId: "" }))
                  }
                >
                  <SelectTrigger id="manual-direction">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debit">Saída (Débito)</SelectItem>
                    <SelectItem value="credit">Entrada (Crédito)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-date">Data *</Label>
                <Input
                  id="manual-date"
                  type="date"
                  required
                  value={manualForm.postedAt}
                  onChange={(e) => setManualForm((f) => ({ ...f, postedAt: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-amount">Valor (R$) *</Label>
                <Input
                  id="manual-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={manualForm.amount}
                  onChange={(e) => setManualForm((f) => ({ ...f, amount: e.target.value }))}
                  placeholder="0.00"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-doc">Nº documento</Label>
                <Input
                  id="manual-doc"
                  value={manualForm.documentNumber}
                  onChange={(e) =>
                    setManualForm((f) => ({ ...f, documentNumber: e.target.value }))
                  }
                  placeholder="Opcional"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="manual-desc">Descrição *</Label>
                <Input
                  id="manual-desc"
                  required
                  value={manualForm.description}
                  onChange={(e) => setManualForm((f) => ({ ...f, description: e.target.value }))}
                  placeholder="Ex.: Tarifa de manutenção bancária"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-cat">Categoria DRE</Label>
                <Select
                  value={manualForm.categoryId || NONE_VALUE}
                  onValueChange={(value) =>
                    setManualForm((f) => ({
                      ...f,
                      categoryId: value === NONE_VALUE ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger id="manual-cat">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Sem categoria</SelectItem>
                    {manualCategories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.id}>
                        {cat.code ? `${cat.code} · ${cat.name}` : cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-cc">Centro de custo</Label>
                <Select
                  value={manualForm.costCenterId || NONE_VALUE}
                  onValueChange={(value) =>
                    setManualForm((f) => ({
                      ...f,
                      costCenterId: value === NONE_VALUE ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger id="manual-cc">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Nenhum</SelectItem>
                    {costCenters.map((cc) => (
                      <SelectItem key={cc.id} value={cc.id}>
                        {cc.code ? `${cc.code} · ${cc.name}` : cc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setManualOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Registrar lançamento"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Vincular / Conciliar Lançamento */}
      <Dialog
        open={Boolean(matchingTx)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setMatchingTx(null);
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Conciliar lançamento bancário</DialogTitle>
            {matchingTx ? (
              <DialogDescription>
                {formatDate(matchingTx.postedAtYmd)} ·{" "}
                <span
                  className={`font-mono font-semibold ${
                    matchingTx.amount >= 0 ? "text-success" : "text-destructive"
                  }`}
                >
                  {formatCurrency(matchingTx.amount)}
                </span>{" "}
                — {matchingTx.description}
              </DialogDescription>
            ) : null}
          </DialogHeader>

          {matchingTx ? (
            <form onSubmit={handleMatchSubmit} className="space-y-4">
              {matchError ? <p className="text-sm text-destructive">{matchError}</p> : null}

              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={matchMode === "title" ? "default" : "outline"}
                  onClick={() => setMatchMode("title")}
                >
                  {matchingIsCredit
                    ? "Vincular a Conta a Receber"
                    : "Vincular a Conta a Pagar"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={matchMode === "category" ? "default" : "outline"}
                  onClick={() => setMatchMode("category")}
                >
                  Conciliar direto por Categoria DRE
                </Button>
              </div>

              {matchMode === "title" ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="match-title-filter">
                      {matchingIsCredit
                        ? "Filtrar títulos a receber em aberto"
                        : "Filtrar contas a pagar em aberto"}
                    </Label>
                    <Input
                      id="match-title-filter"
                      value={matchTitleFilter}
                      onChange={(e) => setMatchTitleFilter(e.target.value)}
                      placeholder="Buscar por cliente/fornecedor, descrição ou documento..."
                    />
                  </div>

                  <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-md border p-2">
                    {matchingIsCredit ? (
                      filteredOpenReceivables.length === 0 ? (
                        <p className="py-4 text-center text-xs text-muted-foreground">
                          Nenhum título a receber em aberto encontrado.
                        </p>
                      ) : (
                        filteredOpenReceivables.map((ar) => {
                          const selected = matchTargetId === ar.id;
                          return (
                            <button
                              key={ar.id}
                              type="button"
                              onClick={() => {
                                setMatchTargetId(ar.id);
                                if (ar.categoryId) setMatchCategoryId(ar.categoryId);
                                if (ar.costCenterId) setMatchCostCenterId(ar.costCenterId);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                                selected
                                  ? "border-primary bg-accent"
                                  : "border-transparent hover:bg-muted/60"
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-medium text-foreground">
                                  {ar.clientName} · {ar.description}
                                </p>
                                <p className="text-[11px] text-muted-foreground">
                                  Venc. {formatDate(ar.dueDateYmd)}
                                  {ar.nossoNumero ? ` · Nosso Nº ${ar.nossoNumero}` : ""}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono font-semibold text-foreground">
                                {formatCurrency(ar.remainingAmount)}
                              </span>
                            </button>
                          );
                        })
                      )
                    ) : filteredOpenPayables.length === 0 ? (
                      <p className="py-4 text-center text-xs text-muted-foreground">
                        Nenhuma conta a pagar em aberto encontrada.
                      </p>
                    ) : (
                      filteredOpenPayables.map((ap) => {
                        const selected = matchTargetId === ap.id;
                        return (
                          <button
                            key={ap.id}
                            type="button"
                            onClick={() => {
                              setMatchTargetId(ap.id);
                              if (ap.categoryId) setMatchCategoryId(ap.categoryId);
                              if (ap.costCenterId) setMatchCostCenterId(ap.costCenterId);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                              selected
                                ? "border-primary bg-accent"
                                : "border-transparent hover:bg-muted/60"
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">
                                {ap.supplierName ? `${ap.supplierName} · ` : ""}
                                {ap.description}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Venc. {formatDate(ap.dueDateYmd)}
                                {ap.documentNumber ? ` · Doc ${ap.documentNumber}` : ""}
                              </p>
                            </div>
                            <span className="shrink-0 font-mono font-semibold text-foreground">
                              {formatCurrency(ap.remainingAmount)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="match-category">
                    Categoria DRE {matchMode === "category" ? "*" : "(opcional)"}
                  </Label>
                  <Select
                    value={matchCategoryId || NONE_VALUE}
                    onValueChange={(value) =>
                      setMatchCategoryId(value === NONE_VALUE ? "" : value)
                    }
                  >
                    <SelectTrigger id="match-category">
                      <SelectValue placeholder="Selecione a categoria" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_VALUE}>Usar padrão do título</SelectItem>
                      {matchCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.code ? `${cat.code} · ${cat.name}` : cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="match-cost-center">Centro de custo</Label>
                  <Select
                    value={matchCostCenterId || NONE_VALUE}
                    onValueChange={(value) =>
                      setMatchCostCenterId(value === NONE_VALUE ? "" : value)
                    }
                  >
                    <SelectTrigger id="match-cost-center">
                      <SelectValue placeholder="Opcional" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_VALUE}>Nenhum</SelectItem>
                      {costCenters.map((cc) => (
                        <SelectItem key={cc.id} value={cc.id}>
                          {cc.code ? `${cc.code} · ${cc.name}` : cc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="match-notes">Observações (opcional)</Label>
                  <Input
                    id="match-notes"
                    value={matchNotes}
                    onChange={(e) => setMatchNotes(e.target.value)}
                    placeholder="Anotação interna sobre esta conciliação"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setMatchingTx(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Conciliando..." : "Confirmar conciliação"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal: Criar Regra a partir da linha do extrato */}
      <ReconciliationRuleDialog
        key={ruleDialog.key}
        open={ruleDialog.open}
        onOpenChange={(nextOpen) => setRuleDialog((prev) => ({ ...prev, open: nextOpen }))}
        initial={ruleDialog.initial}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name }))}
        categories={categories}
        costCenters={costCenters}
        suppliers={suppliers}
        onSaved={(message) => onFeedback({ kind: "success", text: message })}
      />
    </div>
  );
}
