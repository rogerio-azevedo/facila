"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Layers, Paperclip } from "lucide-react";

import {
  createAccountPayableAction,
  updateAccountPayableAction,
} from "@/actions/accounts-payable";
import { PayableAttachmentField } from "@/components/accounts-payable/payable-attachment-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  buildInstallmentSchedule,
  formatCompetenceMonth,
  type InstallmentAmountMode,
} from "@/lib/billing";
import { formatCurrency, formatDate, toDateInputValue } from "@/lib/format-currency";
import { uploadPayableAttachmentFile } from "@/lib/payable-attachment-upload";
import type { AccountPayableFormState } from "@/schemas/accounts-payable";
import { PAYMENT_METHOD_OPTIONS } from "@/schemas/accounts-receivable";
import type { BankAccountOption } from "@/server/dal/bank-accounts";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierOption } from "@/server/dal/suppliers";

type AccountPayableFormValues = {
  supplierId: string;
  bankAccountId: string;
  categoryId: string;
  costCenterId: string;
  description: string;
  amount: string;
  competenceMonth: string;
  issueDate: string;
  dueDate: string;
  paymentMethod: string;
  barcode: string;
  documentNumber: string;
  installments: string;
  installmentAmountMode: InstallmentAmountMode;
  notes: string;
};

type AccountPayableFormProps = {
  mode: "create" | "edit";
  accountPayableId?: string;
  suppliers: SupplierOption[];
  bankAccounts: BankAccountOption[];
  expenseCategories: FinancialCategoryOption[];
  costCenters: CostCenterOption[];
  initial?: Partial<AccountPayableFormValues>;
  attachmentMeta?: {
    filename: string | null;
    mime: string | null;
    size: number | null;
    uploadedAt: Date | null;
  };
  initialUploadError?: string;
  readOnly?: boolean;
};

function defaultDueDateString(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 7);
  return toDateInputValue(d);
}

function buildInitialValues(
  initial?: Partial<AccountPayableFormValues>,
): AccountPayableFormValues {
  return {
    supplierId: "",
    bankAccountId: "",
    categoryId: "",
    costCenterId: "",
    description: "",
    amount: "",
    competenceMonth: formatCompetenceMonth(new Date()),
    issueDate: toDateInputValue(new Date()),
    dueDate: defaultDueDateString(),
    paymentMethod: "",
    barcode: "",
    documentNumber: "",
    installments: "1",
    installmentAmountMode: "repeat_per_installment",
    notes: "",
    ...initial,
  };
}

export function AccountPayableForm({
  mode,
  accountPayableId,
  suppliers,
  bankAccounts,
  expenseCategories,
  costCenters,
  initial,
  attachmentMeta,
  initialUploadError,
  readOnly = false,
}: AccountPayableFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<AccountPayableFormValues>(() =>
    buildInitialValues(initial),
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(initialUploadError ?? null);
  const [state, setState] = useState<AccountPayableFormState>({});
  const [isPending, startTransition] = useTransition();

  const updateField = <K extends keyof AccountPayableFormValues>(
    key: K,
    value: AccountPayableFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const handleSupplierChange = (nextSupplierId: string) => {
    const supplier = suppliers.find((s) => s.id === nextSupplierId);
    setValues((current) => ({
      ...current,
      supplierId: nextSupplierId,
      categoryId:
        !current.categoryId && supplier?.defaultCategoryId
          ? supplier.defaultCategoryId
          : current.categoryId,
    }));
  };

  const parsedAmount = Number(values.amount.replace(",", "."));
  const parsedInstallments = Math.min(
    Math.max(Math.trunc(Number(values.installments) || 1), 1),
    36,
  );

  const installmentPreview = useMemo(() => {
    if (
      mode !== "create" ||
      parsedInstallments <= 1 ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      !values.competenceMonth ||
      !values.dueDate
    ) {
      return [];
    }

    const firstComp = new Date(`${values.competenceMonth}-01T00:00:00.000Z`);
    const firstDue = new Date(`${values.dueDate}T00:00:00.000Z`);
    if (Number.isNaN(firstComp.getTime()) || Number.isNaN(firstDue.getTime())) {
      return [];
    }

    return buildInstallmentSchedule({
      totalAmount: parsedAmount,
      installments: parsedInstallments,
      mode: values.installmentAmountMode,
      firstCompetenceDate: firstComp,
      firstDueDate: firstDue,
      baseDescription: values.description || "Despesa",
    });
  }, [
    mode,
    parsedInstallments,
    parsedAmount,
    values.competenceMonth,
    values.dueDate,
    values.installmentAmountMode,
    values.description,
  ]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startTransition(async () => {
      setUploadError(null);

      if (mode === "create") {
        const result = await createAccountPayableAction({
          supplierId: values.supplierId,
          bankAccountId: values.bankAccountId,
          categoryId: values.categoryId,
          costCenterId: values.costCenterId,
          description: values.description,
          amount: values.amount,
          competenceDate: `${values.competenceMonth}-01`,
          issueDate: values.issueDate,
          dueDate: values.dueDate,
          paymentMethod: values.paymentMethod,
          barcode: values.barcode,
          documentNumber: values.documentNumber,
          installments: values.installments,
          installmentAmountMode: values.installmentAmountMode,
          notes: values.notes,
        });

        if (!result.success || !result.accountPayableId) {
          setState(result);
          return;
        }

        if (pendingFile) {
          try {
            await uploadPayableAttachmentFile(result.accountPayableId, pendingFile);
          } catch (error) {
            const msg =
              error instanceof Error
                ? error.message
                : "Conta criada, mas não foi possível enviar o anexo.";
            router.push(
              `/accounts-payable/${result.accountPayableId}?uploadError=${encodeURIComponent(msg)}`,
            );
            return;
          }
        }

        const createdIds = result.createdIds ?? [result.accountPayableId];
        router.push(
          createdIds.length === 1
            ? `/accounts-payable/${createdIds[0]}`
            : "/accounts-payable",
        );
        router.refresh();
        return;
      }

      if (!accountPayableId) return;

      const result = await updateAccountPayableAction(accountPayableId, {
        supplierId: values.supplierId,
        bankAccountId: values.bankAccountId,
        categoryId: values.categoryId,
        costCenterId: values.costCenterId,
        description: values.description,
        amount: values.amount,
        competenceDate: `${values.competenceMonth}-01`,
        dueDate: values.dueDate,
        paymentMethod: values.paymentMethod,
        barcode: values.barcode,
        documentNumber: values.documentNumber,
        notes: values.notes,
      });

      if (!result.success) {
        setState(result);
        return;
      }

      setState({ success: true });
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>
            {mode === "create" ? "Dados da conta a pagar" : "Dados do lançamento"}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.errors?.form ? (
            <p className="text-sm text-destructive">{state.errors.form.join(", ")}</p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="description">Descrição</Label>
              <Input
                id="description"
                value={values.description}
                onChange={(e) => updateField("description", e.target.value)}
                placeholder="Ex.: Aluguel escritório, Servidor Cloudflare, Energia elétrica"
                disabled={readOnly}
                required
              />
              {state.errors?.description ? (
                <p className="text-sm text-destructive">{state.errors.description[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="supplierId">Fornecedor (opcional)</Label>
              <Select
                value={values.supplierId || "__none__"}
                onValueChange={(value) =>
                  handleSupplierChange(value === "__none__" ? "" : value)
                }
                disabled={readOnly}
              >
                <SelectTrigger id="supplierId" className="w-full">
                  <SelectValue placeholder="Selecione o fornecedor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem fornecedor vinculado</SelectItem>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {state.errors?.supplierId ? (
                <p className="text-sm text-destructive">{state.errors.supplierId[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">
                {mode === "create" &&
                parsedInstallments > 1 &&
                values.installmentAmountMode === "split_total"
                  ? "Valor total a parcelar (R$)"
                  : mode === "create" && parsedInstallments > 1
                    ? "Valor de cada parcela / mês (R$)"
                    : "Valor (R$)"}
              </Label>
              <Input
                id="amount"
                type="number"
                min="0.01"
                step="0.01"
                value={values.amount}
                onChange={(e) => updateField("amount", e.target.value)}
                disabled={readOnly}
                required
              />
              {state.errors?.amount ? (
                <p className="text-sm text-destructive">{state.errors.amount[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="competenceMonth">
                {mode === "create" && parsedInstallments > 1
                  ? "Competência da 1ª parcela"
                  : "Competência (DRE)"}
              </Label>
              <Input
                id="competenceMonth"
                type="month"
                value={values.competenceMonth}
                onChange={(e) => updateField("competenceMonth", e.target.value)}
                disabled={readOnly}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="issueDate">Data de emissão</Label>
                <Input
                  id="issueDate"
                  type="date"
                  value={values.issueDate}
                  onChange={(e) => updateField("issueDate", e.target.value)}
                  disabled={readOnly || mode === "edit"}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="dueDate">
                  {mode === "create" && parsedInstallments > 1
                    ? "Vencimento da 1ª parcela"
                    : "Vencimento"}
                </Label>
                <Input
                  id="dueDate"
                  type="date"
                  value={values.dueDate}
                  onChange={(e) => updateField("dueDate", e.target.value)}
                  disabled={readOnly}
                  required
                />
                {state.errors?.dueDate ? (
                  <p className="text-sm text-destructive">{state.errors.dueDate[0]}</p>
                ) : null}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="documentNumber">Número do documento / NF (opcional)</Label>
              <Input
                id="documentNumber"
                value={values.documentNumber}
                onChange={(e) => updateField("documentNumber", e.target.value)}
                placeholder="Ex.: NF 004521"
                disabled={readOnly}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="barcode">Código de barras / Linha digitável (opcional)</Label>
              <Input
                id="barcode"
                value={values.barcode}
                onChange={(e) => updateField("barcode", e.target.value)}
                placeholder="Cole a linha digitável ou código de barras"
                disabled={readOnly}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {mode === "create" ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Layers className="size-4 text-primary" />
              Parcelamento ou recorrência mensal (opcional)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="installments">Quantidade de parcelas / meses (1 a 36)</Label>
                <Input
                  id="installments"
                  type="number"
                  min="1"
                  max="36"
                  value={values.installments}
                  onChange={(e) => updateField("installments", e.target.value)}
                />
              </div>

              {parsedInstallments > 1 ? (
                <div className="space-y-2">
                  <Label htmlFor="installmentAmountMode">Regra de cálculo</Label>
                  <Select
                    value={values.installmentAmountMode}
                    onValueChange={(value) =>
                      updateField("installmentAmountMode", value as InstallmentAmountMode)
                    }
                  >
                    <SelectTrigger id="installmentAmountMode" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="repeat_per_installment">
                        Repetir valor mensalmente (despesa recorrente)
                      </SelectItem>
                      <SelectItem value="split_total">
                        Dividir valor total entre as parcelas
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            {installmentPreview.length > 1 ? (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="h-8 py-1.5 text-xs uppercase">Parcela</TableHead>
                      <TableHead className="h-8 py-1.5 text-xs uppercase">Competência</TableHead>
                      <TableHead className="h-8 py-1.5 text-xs uppercase">Vencimento</TableHead>
                      <TableHead className="h-8 py-1.5 text-right text-xs uppercase">
                        Valor
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {installmentPreview.slice(0, 6).map((item) => (
                      <TableRow key={item.installmentNumber}>
                        <TableCell className="py-1.5 text-sm font-medium">
                          {item.installmentNumber}/{item.installmentTotal}
                        </TableCell>
                        <TableCell className="py-1.5 text-sm">
                          {formatCompetenceMonth(item.competenceDate)}
                        </TableCell>
                        <TableCell className="py-1.5 text-sm">
                          {formatDate(item.dueDate)}
                        </TableCell>
                        <TableCell className="py-1.5 text-right text-sm tabular-nums">
                          {formatCurrency(item.amountNumber)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {installmentPreview.length > 6 ? (
                      <TableRow>
                        <TableCell
                          colSpan={4}
                          className="py-1.5 text-center text-xs text-muted-foreground"
                        >
                          + {installmentPreview.length - 6} parcela(s) até{" "}
                          {formatDate(
                            installmentPreview[installmentPreview.length - 1]!.dueDate,
                          )}
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </TableBody>
                </Table>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Classificação DRE e pagamento</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="categoryId">Categoria DRE (Despesa / Custo)</Label>
              <Select
                value={values.categoryId || "__none__"}
                onValueChange={(value) =>
                  updateField("categoryId", value === "__none__" ? "" : value)
                }
                disabled={readOnly}
              >
                <SelectTrigger id="categoryId" className="w-full">
                  <SelectValue placeholder="Selecione a categoria" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem categoria definida</SelectItem>
                  {expenseCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.code ? `${cat.code} · ` : ""}
                      {cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="costCenterId">Centro de custo</Label>
              <Select
                value={values.costCenterId || "__none__"}
                onValueChange={(value) =>
                  updateField("costCenterId", value === "__none__" ? "" : value)
                }
                disabled={readOnly}
              >
                <SelectTrigger id="costCenterId" className="w-full">
                  <SelectValue placeholder="Nenhum" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Nenhum</SelectItem>
                  {costCenters.map((cc) => (
                    <SelectItem key={cc.id} value={cc.id}>
                      {cc.code ? `${cc.code} · ` : ""}
                      {cc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bankAccountId">Conta bancária prevista</Label>
              <Select
                value={values.bankAccountId || "__none__"}
                onValueChange={(value) =>
                  updateField("bankAccountId", value === "__none__" ? "" : value)
                }
                disabled={readOnly}
              >
                <SelectTrigger id="bankAccountId" className="w-full">
                  <SelectValue placeholder="Definir no pagamento" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Definir no pagamento</SelectItem>
                  {bankAccounts.map((bank) => (
                    <SelectItem key={bank.id} value={bank.id}>
                      {bank.name}
                      {bank.bankName ? ` · ${bank.bankName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="paymentMethod">Forma de pagamento prevista</Label>
              <Select
                value={values.paymentMethod || "__none__"}
                onValueChange={(value) =>
                  updateField("paymentMethod", value === "__none__" ? "" : value)
                }
                disabled={readOnly}
              >
                <SelectTrigger id="paymentMethod" className="w-full">
                  <SelectValue placeholder="Definir no pagamento" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Definir no pagamento</SelectItem>
                  {PAYMENT_METHOD_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="notes">Observações</Label>
              <Input
                id="notes"
                value={values.notes}
                onChange={(e) => updateField("notes", e.target.value)}
                disabled={readOnly}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Paperclip className="size-4 text-primary" />
            Boleto, NF ou comprovante (R2)
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PayableAttachmentField
            mode={mode}
            accountPayableId={accountPayableId}
            filename={attachmentMeta?.filename ?? null}
            mime={attachmentMeta?.mime ?? null}
            size={attachmentMeta?.size ?? null}
            uploadedAt={attachmentMeta?.uploadedAt ?? null}
            pendingFile={pendingFile}
            onPendingFileChange={setPendingFile}
            disabled={isPending}
          />
          {uploadError ? <p className="mt-2 text-sm text-destructive">{uploadError}</p> : null}
        </CardContent>
      </Card>

      {state.success && mode === "edit" ? (
        <p className="text-sm text-success">Alterações salvas com sucesso.</p>
      ) : null}

      {!readOnly ? (
        <div className="flex items-center gap-2">
          <Button type="submit" disabled={isPending}>
            {isPending
              ? "Salvando..."
              : mode === "create"
                ? parsedInstallments > 1
                  ? `Criar ${parsedInstallments} lançamentos`
                  : "Criar conta a pagar"
                : "Salvar alterações"}
          </Button>
          <Button variant="outline" asChild>
            <Link href="/accounts-payable">Cancelar</Link>
          </Button>
        </div>
      ) : null}
    </form>
  );
}
