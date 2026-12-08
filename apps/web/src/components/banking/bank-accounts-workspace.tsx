"use client";

import {
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  LandmarkIcon,
  PencilIcon,
  PlusIcon,
  ShieldCheckIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  archiveBankAccountAction,
  createBankAccountAction,
  updateBankAccountAction,
} from "@/actions/bank-accounts";
import { InterConfigSheet } from "@/components/banking/inter-config-sheet";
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
import { formatCurrency, formatDate } from "@/lib/format-currency";
import {
  bankAccountStatusLabels,
  bankAccountTypeLabels,
  type BankAccountFormState,
  type BankAccountStatus,
  type BankAccountType,
} from "@/schemas/bank-accounts";

export type BankAccountCardItem = {
  id: string;
  name: string;
  accountType: BankAccountType;
  bankCode: string | null;
  bankName: string | null;
  agency: string | null;
  agencyDigit: string | null;
  accountNumber: string | null;
  accountDigit: string | null;
  lateFeePercent: number | null;
  dailyInterestPercent: number | null;
  paymentInstructions: string | null;
  currency: string;
  isDefault: boolean;
  status: BankAccountStatus;
  statementSyncStartDate: string | null;
  hasInterCredentials: boolean;
  interCertFilename: string | null;
  interCredentialsUploadedAt: Date | null;
  hasInterWebhook: boolean;
  interWebhookRegisteredAt: Date | null;
  interLastSyncAt: Date | null;
  interLastBalance: number | null;
  computedBalance: number;
  unmatchedCount: number;
};

type BankAccountsWorkspaceProps = {
  accounts: BankAccountCardItem[];
  canManageCredentials: boolean;
  onOpenStatement: (accountId: string, onlyUnmatched?: boolean) => void;
  onFeedback: (feedback: { kind: "success" | "error"; text: string }) => void;
};

type BankAccountFormValues = {
  name: string;
  accountType: BankAccountType;
  bankCode: string;
  bankName: string;
  agency: string;
  agencyDigit: string;
  accountNumber: string;
  accountDigit: string;
  lateFeePercent: string;
  dailyInterestPercent: string;
  paymentInstructions: string;
  isDefault: boolean;
  status: "active" | "inactive";
  statementSyncStartDate: string;
};

const EMPTY_FORM: BankAccountFormValues = {
  name: "",
  accountType: "checking",
  bankCode: "",
  bankName: "",
  agency: "",
  agencyDigit: "",
  accountNumber: "",
  accountDigit: "",
  lateFeePercent: "2",
  dailyInterestPercent: "0.033",
  paymentInstructions: "",
  isDefault: false,
  status: "active",
  statementSyncStartDate: "",
};

function isInterBank(code: string | null): boolean {
  if (!code) return false;
  const digits = code.replace(/\D/g, "");
  return digits === "77" || digits === "077";
}

export function BankAccountsWorkspace({
  accounts,
  canManageCredentials,
  onOpenStatement,
  onFeedback,
}: BankAccountsWorkspaceProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [interSheetAccountId, setInterSheetAccountId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const interSheetAccount =
    accounts.find((acc) => acc.id === interSheetAccountId) ?? null;
  const [values, setValues] = useState<BankAccountFormValues>(EMPTY_FORM);
  const [formState, setFormState] = useState<BankAccountFormState>({});
  const [isPending, startTransition] = useTransition();

  function openCreate(presetInter = false) {
    setEditingId(null);
    setValues(
      presetInter
        ? {
            ...EMPTY_FORM,
            name: "Banco Inter — Principal",
            bankCode: "077",
            bankName: "Banco Inter",
            agency: "0001",
            isDefault: accounts.length === 0,
          }
        : {
            ...EMPTY_FORM,
            isDefault: accounts.length === 0,
          },
    );
    setFormState({});
    setDialogOpen(true);
  }

  function openEdit(account: BankAccountCardItem) {
    setEditingId(account.id);
    setValues({
      name: account.name,
      accountType: account.accountType,
      bankCode: account.bankCode ?? "",
      bankName: account.bankName ?? "",
      agency: account.agency ?? "",
      agencyDigit: account.agencyDigit ?? "",
      accountNumber: account.accountNumber ?? "",
      accountDigit: account.accountDigit ?? "",
      lateFeePercent: account.lateFeePercent !== null ? String(account.lateFeePercent) : "",
      dailyInterestPercent:
        account.dailyInterestPercent !== null ? String(account.dailyInterestPercent) : "",
      paymentInstructions: account.paymentInstructions ?? "",
      isDefault: account.isDefault,
      status: account.status === "inactive" ? "inactive" : "active",
      statementSyncStartDate: account.statementSyncStartDate ?? "",
    });
    setFormState({});
    setDialogOpen(true);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormState({});

    startTransition(async () => {
      const payload = {
        ...values,
        currency: "BRL",
      };
      const result = editingId
        ? await updateBankAccountAction(editingId, payload)
        : await createBankAccountAction(payload);

      if (!result.success) {
        setFormState(result);
        return;
      }

      setDialogOpen(false);
      onFeedback({
        kind: "success",
        text: editingId
          ? "Conta bancária atualizada com sucesso."
          : "Conta bancária cadastrada com sucesso.",
      });
      router.refresh();
    });
  }

  function handleArchive(account: BankAccountCardItem) {
    if (!window.confirm(`Deseja arquivar a conta "${account.name}"?`)) {
      return;
    }

    startTransition(async () => {
      const result = await archiveBankAccountAction(account.id);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text: result.errors?.form?.join(", ") ?? "Não foi possível arquivar a conta.",
        });
        return;
      }
      onFeedback({ kind: "success", text: `Conta "${account.name}" arquivada.` });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Gerencie contas bancárias, caixa interno, multa/mora padrão e integração com o Banco
          Inter (077).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => openCreate(true)}>
            <LandmarkIcon className="mr-1.5 size-4" aria-hidden="true" />
            Nova conta Inter (077)
          </Button>
          <Button size="sm" onClick={() => openCreate(false)}>
            <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
            Nova conta
          </Button>
        </div>
      </div>

      {accounts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <LandmarkIcon className="mb-3 size-9 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">Nenhuma conta bancária cadastrada</p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Cadastre sua conta do Banco Inter (077) ou outras contas correntes e caixas para
              habilitar boletos/Pix, extrato OFX e conciliação bancária.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={() => openCreate(true)}>Cadastrar conta Banco Inter (077)</Button>
              <Button variant="outline" onClick={() => openCreate(false)}>
                Outra conta / caixa
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.map((account) => {
            const interAccount = isInterBank(account.bankCode);

            return (
              <Card key={account.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base text-foreground">
                        {account.name}
                      </CardTitle>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {bankAccountTypeLabels[account.accountType]}
                        {account.bankName || account.bankCode
                          ? ` · ${account.bankName ?? "Banco"}${account.bankCode ? ` (${account.bankCode})` : ""}`
                          : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {account.isDefault ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                          <StarIcon className="size-3" aria-hidden="true" />
                          Padrão
                        </span>
                      ) : null}
                      {account.status === "inactive" ? (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          {bankAccountStatusLabels[account.status]}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 text-sm">
                  {/* Saldo contábil + badge de pendências */}
                  <div className="flex items-center justify-between rounded-md border bg-card px-3 py-2.5">
                    <div>
                      <span className="text-[11px] text-muted-foreground">Saldo contábil</span>
                      <p
                        className={`font-mono text-lg font-semibold tabular-nums ${
                          account.computedBalance < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {formatCurrency(account.computedBalance)}
                      </p>
                    </div>
                    {account.unmatchedCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenStatement(account.id, true)}
                        className="rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning transition-opacity hover:opacity-85"
                      >
                        {account.unmatchedCount} pendente{account.unmatchedCount === 1 ? "" : "s"}
                      </button>
                    ) : (
                      <span className="rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
                        Conciliada
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 text-xs">
                    <div>
                      <span className="text-muted-foreground">Agência</span>
                      <p className="font-mono font-medium text-foreground">
                        {account.agency
                          ? `${account.agency}${account.agencyDigit ? `-${account.agencyDigit}` : ""}`
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Conta</span>
                      <p className="font-mono font-medium text-foreground">
                        {account.accountNumber
                          ? `${account.accountNumber}${account.accountDigit ? `-${account.accountDigit}` : ""}`
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Multa atraso</span>
                      <p className="font-medium text-foreground">
                        {account.lateFeePercent !== null ? `${account.lateFeePercent}%` : "—"}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Juros ao dia</span>
                      <p className="font-medium text-foreground">
                        {account.dailyInterestPercent !== null
                          ? `${account.dailyInterestPercent}%`
                          : "—"}
                      </p>
                    </div>
                    {account.statementSyncStartDate ? (
                      <div className="col-span-2 border-t pt-2">
                        <span className="text-muted-foreground">Corte do extrato (início)</span>
                        <p className="font-mono font-medium text-foreground">
                          {formatDate(account.statementSyncStartDate)}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  {interAccount ? (
                    <div className="flex items-center justify-between rounded-md border border-primary/20 bg-accent/50 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2">
                        {account.hasInterCredentials ? (
                          <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
                        ) : (
                          <ShieldCheckIcon className="size-4 text-primary" aria-hidden="true" />
                        )}
                        <span className="font-medium text-foreground">
                          {account.hasInterCredentials
                            ? "API Inter v3 conectada"
                            : "Conta Inter (077) pronta para mTLS"}
                        </span>
                      </div>
                      {account.interLastBalance !== null ? (
                        <span className="font-mono font-semibold text-foreground">
                          {formatCurrency(account.interLastBalance)}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenStatement(account.id, false)}
                    >
                      <FileSpreadsheetIcon className="mr-1.5 size-3.5" aria-hidden="true" />
                      Extrato
                    </Button>
                    {interAccount ? (
                      <Button
                        variant={account.hasInterCredentials ? "outline" : "default"}
                        size="sm"
                        onClick={() => setInterSheetAccountId(account.id)}
                      >
                        <ShieldCheckIcon className="mr-1.5 size-3.5" aria-hidden="true" />
                        {account.hasInterCredentials ? "Inter v3" : "Conectar Inter"}
                      </Button>
                    ) : null}
                    <Button variant="outline" size="sm" onClick={() => openEdit(account)}>
                      <PencilIcon className="mr-1.5 size-3.5" aria-hidden="true" />
                      Editar
                    </Button>
                    {canManageCredentials ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleArchive(account)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2Icon className="mr-1 size-3.5" aria-hidden="true" />
                        Arquivar
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Editar conta bancária" : "Nova conta bancária"}
            </DialogTitle>
            <DialogDescription>
              Para contas do Banco Inter, use o código 077. As credenciais mTLS são configuradas no
              painel Inter v3 da conta.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {formState.errors?.form ? (
              <p className="text-sm text-destructive">{formState.errors.form.join(", ")}</p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bank-name-label">Nome da conta *</Label>
                <Input
                  id="bank-name-label"
                  required
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                  placeholder="Ex.: Banco Inter PJ, Caixa Interno"
                />
                {formState.errors?.name ? (
                  <p className="text-xs text-destructive">{formState.errors.name.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-account-type">Tipo de conta</Label>
                <Select
                  value={values.accountType}
                  onValueChange={(value: BankAccountType) =>
                    setValues((v) => ({ ...v, accountType: value }))
                  }
                >
                  <SelectTrigger id="bank-account-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="checking">Conta Corrente</SelectItem>
                    <SelectItem value="savings">Poupança</SelectItem>
                    <SelectItem value="cash">Caixa Interno</SelectItem>
                    <SelectItem value="investment">Investimento</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-status">Status</Label>
                <Select
                  value={values.status}
                  onValueChange={(value: "active" | "inactive") =>
                    setValues((v) => ({ ...v, status: value }))
                  }
                >
                  <SelectTrigger id="bank-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Ativa</SelectItem>
                    <SelectItem value="inactive">Inativa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-code">Código do banco</Label>
                <Input
                  id="bank-code"
                  value={values.bankCode}
                  onChange={(e) => setValues((v) => ({ ...v, bankCode: e.target.value }))}
                  placeholder="077 (Banco Inter)"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-institution">Instituição</Label>
                <Input
                  id="bank-institution"
                  value={values.bankName}
                  onChange={(e) => setValues((v) => ({ ...v, bankName: e.target.value }))}
                  placeholder="Banco Inter"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="bank-agency">Agência</Label>
                  <Input
                    id="bank-agency"
                    value={values.agency}
                    onChange={(e) => setValues((v) => ({ ...v, agency: e.target.value }))}
                    placeholder="0001"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bank-agency-dv">DV</Label>
                  <Input
                    id="bank-agency-dv"
                    value={values.agencyDigit}
                    onChange={(e) => setValues((v) => ({ ...v, agencyDigit: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="bank-account-num">Conta</Label>
                  <Input
                    id="bank-account-num"
                    value={values.accountNumber}
                    onChange={(e) => setValues((v) => ({ ...v, accountNumber: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bank-account-dv">DV</Label>
                  <Input
                    id="bank-account-dv"
                    value={values.accountDigit}
                    onChange={(e) => setValues((v) => ({ ...v, accountDigit: e.target.value }))}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-late-fee">Multa por atraso (%)</Label>
                <Input
                  id="bank-late-fee"
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={values.lateFeePercent}
                  onChange={(e) => setValues((v) => ({ ...v, lateFeePercent: e.target.value }))}
                  placeholder="2.00"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bank-daily-interest">Juros ao dia (%)</Label>
                <Input
                  id="bank-daily-interest"
                  type="number"
                  min="0"
                  max="100"
                  step="0.0001"
                  value={values.dailyInterestPercent}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, dailyInterestPercent: e.target.value }))
                  }
                  placeholder="0.0333"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bank-instructions">Instruções padrão no boleto</Label>
                <Input
                  id="bank-instructions"
                  value={values.paymentInstructions}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, paymentInstructions: e.target.value }))
                  }
                  placeholder="Ex.: Não receber após 60 dias do vencimento."
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="bank-statement-sync-start-date">
                  Data inicial do extrato (corte)
                </Label>
                <Input
                  id="bank-statement-sync-start-date"
                  type="date"
                  value={values.statementSyncStartDate}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, statementSyncStartDate: e.target.value }))
                  }
                />
                <p className="text-xs text-muted-foreground">
                  Lançamentos anteriores a esta data são ignorados ao sincronizar com o Inter ou
                  importar OFX. Se ficar vazio, usa automaticamente a data do Saldo inicial.
                </p>
                {formState.errors?.statementSyncStartDate ? (
                  <p className="text-xs text-destructive">
                    {formState.errors.statementSyncStartDate.join(", ")}
                  </p>
                ) : null}
              </div>

              <label className="flex items-center gap-2 text-sm text-foreground sm:col-span-2">
                <input
                  type="checkbox"
                  checked={values.isDefault}
                  onChange={(e) => setValues((v) => ({ ...v, isDefault: e.target.checked }))}
                  className="size-4 rounded border-input accent-primary"
                />
                Definir como conta bancária padrão da empresa
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : editingId ? "Salvar alterações" : "Criar conta"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <InterConfigSheet
        key={interSheetAccount?.id ?? "none"}
        account={interSheetAccount}
        open={Boolean(interSheetAccount)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setInterSheetAccountId(null);
          }
        }}
        canManageCredentials={canManageCredentials}
      />
    </div>
  );
}
