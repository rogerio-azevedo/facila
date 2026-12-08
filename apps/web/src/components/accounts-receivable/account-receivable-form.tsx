"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Calculator, Layers, Sparkles } from "lucide-react";

import {
  createAccountReceivableAction,
  updateAccountReceivableAction,
} from "@/actions/accounts-receivable";
import { InterBoletoProgressDialog } from "@/components/billing/inter-boleto-progress-dialog";
import { NfseEmissionProgressDialog } from "@/components/service-invoices/nfse-emission-progress-dialog";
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
import { useInterBatchBoleto, type InterBoletoTarget } from "@/hooks/use-inter-batch-boleto";
import { useNfseBatchEmission } from "@/hooks/use-nfse-batch-emission";
import {
  buildDueDateFromContract,
  buildInstallmentSchedule,
  formatCompetenceMonth,
  type InstallmentAmountMode,
} from "@/lib/billing";
import { formatCurrency, formatDate, toDateInputValue } from "@/lib/format-currency";
import { isInterBankCode } from "@/lib/inter-helpers";
import { appendReturnTo } from "@/lib/return-to";
import { estimateTaxPreview } from "@/lib/tax-preview";
import {
  PAYMENT_METHOD_OPTIONS,
  type AccountReceivableFormState,
} from "@/schemas/accounts-receivable";
import type { BankAccountOption } from "@/server/dal/bank-accounts";
import type { ClientBillingInfo } from "@/server/dal/clients";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { IssuerServiceProfileOption } from "@/server/dal/issuer-service-profiles";
import type { IssuerOption } from "@/server/dal/issuers";

type ContractOption = {
  id: string;
  clientId: string;
  name: string;
  description: string | null;
  amount: string;
  dueDay: number;
  paymentMethod?: string | null;
  issuerId?: string | null;
  issuerServiceProfileId?: string | null;
  bankAccountId?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
};

type AccountReceivableFormValues = {
  clientId: string;
  contractId: string;
  description: string;
  amount: string;
  unconditionalDiscount: string;
  competenceMonth: string;
  issueDate: string;
  dueDate: string;
  installments: string;
  installmentAmountMode: InstallmentAmountMode;
  paymentMethod: string;
  bankAccountId: string;
  categoryId: string;
  costCenterId: string;
  issuerId: string;
  issuerServiceProfileId: string;
  notes: string;
};

type AccountReceivableFormProps = {
  mode: "create" | "edit";
  accountReceivableId?: string;
  clients: ClientBillingInfo[];
  contracts: ContractOption[];
  issuers?: IssuerOption[];
  serviceProfiles?: IssuerServiceProfileOption[];
  bankAccounts?: BankAccountOption[];
  incomeCategories?: FinancialCategoryOption[];
  costCenters?: CostCenterOption[];
  initial?: Partial<AccountReceivableFormValues>;
  readOnly?: boolean;
  backHref?: string;
  returnTo?: string;
};

function defaultDueDateString(): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 5);
  return toDateInputValue(d);
}

function buildInitialValues(
  initial?: Partial<AccountReceivableFormValues>,
): AccountReceivableFormValues {
  return {
    clientId: "",
    contractId: "",
    description: "",
    amount: "",
    unconditionalDiscount: "0",
    competenceMonth: formatCompetenceMonth(new Date()),
    issueDate: toDateInputValue(new Date()),
    dueDate: defaultDueDateString(),
    installments: "1",
    installmentAmountMode: "split_total",
    paymentMethod: "",
    bankAccountId: "",
    categoryId: "",
    costCenterId: "",
    issuerId: "",
    issuerServiceProfileId: "",
    notes: "",
    ...initial,
  };
}

export function AccountReceivableForm({
  mode,
  accountReceivableId,
  clients,
  contracts,
  issuers = [],
  serviceProfiles = [],
  bankAccounts = [],
  incomeCategories = [],
  costCenters = [],
  initial,
  readOnly = false,
  backHref = "/accounts-receivable",
  returnTo,
}: AccountReceivableFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<AccountReceivableFormValues>(() =>
    buildInitialValues(initial),
  );
  const [autoEmitNfse, setAutoEmitNfse] = useState(false);
  const [autoEmitBoleto, setAutoEmitBoleto] = useState(false);
  const [queuedBoletoTargets, setQueuedBoletoTargets] = useState<InterBoletoTarget[] | null>(
    null,
  );
  const [postEmissionRedirect, setPostEmissionRedirect] = useState<string | null>(null);
  const [state, setState] = useState<AccountReceivableFormState>({});
  const [isPending, startTransition] = useTransition();
  const { open, items, running, startEmission, retryFailed, close } = useNfseBatchEmission();
  const interBatch = useInterBatchBoleto();

  const hasConfiguredInterAccount = bankAccounts.some(
    (b) => isInterBankCode(b.bankCode) && b.hasInterCredentials,
  );

  const defaultIssuer = issuers.find((i) => i.isDefault) ?? (issuers.length === 1 ? issuers[0] : null);
  const selectedClient = clients.find((c) => c.id === values.clientId) ?? null;
  const clientContracts = contracts.filter((c) => c.clientId === values.clientId);

  const effectiveIssuerId =
    values.issuerId || selectedClient?.defaultIssuerId || defaultIssuer?.id || "";
  const effectiveIssuer = issuers.find((i) => i.id === effectiveIssuerId) ?? null;

  const availableProfiles = effectiveIssuerId
    ? serviceProfiles.filter((p) => p.issuerId === effectiveIssuerId)
    : serviceProfiles;

  const effectiveProfile =
    serviceProfiles.find((p) => p.id === values.issuerServiceProfileId) ??
    availableProfiles.find((p) => p.isDefault) ??
    (availableProfiles.length === 1 ? availableProfiles[0] : null);

  const updateField = <K extends keyof AccountReceivableFormValues>(
    key: K,
    value: AccountReceivableFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
  };

  const handleClientChange = (nextClientId: string) => {
    const client = clients.find((c) => c.id === nextClientId);
    setValues((current) => ({
      ...current,
      clientId: nextClientId,
      contractId: "",
      issuerId: client?.defaultIssuerId ?? current.issuerId,
      bankAccountId: client?.defaultBankAccountId ?? current.bankAccountId,
      paymentMethod: client?.defaultPaymentMethod ?? current.paymentMethod,
    }));
  };

  const handleContractChange = (nextContractId: string) => {
    if (!nextContractId) {
      updateField("contractId", "");
      return;
    }

    const contract = contracts.find((item) => item.id === nextContractId);
    if (!contract) {
      updateField("contractId", nextContractId);
      return;
    }

    setValues((current) => {
      const compDate = current.competenceMonth
        ? new Date(`${current.competenceMonth}-01T00:00:00.000Z`)
        : new Date();
      const dueDate = buildDueDateFromContract(compDate, contract.dueDay);

      return {
        ...current,
        contractId: nextContractId,
        description: contract.description ?? contract.name,
        amount: contract.amount,
        dueDate: toDateInputValue(dueDate),
        issuerId: contract.issuerId ?? current.issuerId,
        issuerServiceProfileId:
          contract.issuerServiceProfileId ?? current.issuerServiceProfileId,
        bankAccountId: contract.bankAccountId ?? current.bankAccountId,
        categoryId: contract.categoryId ?? current.categoryId,
        costCenterId: contract.costCenterId ?? current.costCenterId,
        paymentMethod: contract.paymentMethod ?? current.paymentMethod,
      };
    });
  };

  const handleCompetenceMonthChange = (nextMonth: string) => {
    setValues((current) => {
      if (mode === "edit" || !current.contractId || !nextMonth) {
        return { ...current, competenceMonth: nextMonth };
      }

      const contract = contracts.find((item) => item.id === current.contractId);
      if (!contract) {
        return { ...current, competenceMonth: nextMonth };
      }

      const compDate = new Date(`${nextMonth}-01T00:00:00.000Z`);
      return {
        ...current,
        competenceMonth: nextMonth,
        dueDate: toDateInputValue(buildDueDateFromContract(compDate, contract.dueDay)),
      };
    });
  };

  const handleIssuerChange = (nextIssuerId: string) => {
    setValues((current) => {
      const targetIssuerId = nextIssuerId || defaultIssuer?.id || "";
      const stillMatches =
        !current.issuerServiceProfileId ||
        serviceProfiles.some(
          (profile) =>
            profile.id === current.issuerServiceProfileId &&
            (!targetIssuerId || profile.issuerId === targetIssuerId),
        );

      return {
        ...current,
        issuerId: nextIssuerId,
        issuerServiceProfileId: stillMatches ? current.issuerServiceProfileId : "",
      };
    });
  };

  const handleProfileChange = (nextProfileId: string) => {
    const profile = serviceProfiles.find((p) => p.id === nextProfileId);
    setValues((current) => ({
      ...current,
      issuerServiceProfileId: nextProfileId,
      description:
        !current.description.trim() && profile?.defaultDescription
          ? profile.defaultDescription
          : current.description,
      categoryId:
        !current.categoryId && profile?.defaultCategoryId
          ? profile.defaultCategoryId
          : current.categoryId,
    }));
  };

  const parsedAmount = Number(values.amount.replace(",", "."));
  const parsedDiscount = Number((values.unconditionalDiscount || "0").replace(",", "."));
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
      baseDescription: values.description || "Cobrança avulsa",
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

  const taxPreview = useMemo(() => {
    if (
      !selectedClient ||
      !effectiveIssuer ||
      !effectiveProfile ||
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0
    ) {
      return null;
    }

    const unitAmount =
      mode === "create" && parsedInstallments > 1 && values.installmentAmountMode === "split_total"
        ? Number((parsedAmount / parsedInstallments).toFixed(2))
        : parsedAmount;

    const unitDiscount =
      mode === "create" && parsedInstallments > 1 && values.installmentAmountMode === "split_total"
        ? Number(((Number.isFinite(parsedDiscount) ? parsedDiscount : 0) / parsedInstallments).toFixed(2))
        : Number.isFinite(parsedDiscount)
          ? parsedDiscount
          : 0;

    return estimateTaxPreview({
      vServ: unitAmount,
      unconditionalDiscount: unitDiscount,
      issuer: { opSimpNac: effectiveIssuer.opSimpNac },
      profile: effectiveProfile,
      client: {
        personType: selectedClient.personType,
        taxRegime: selectedClient.taxRegime,
      },
    });
  }, [
    selectedClient,
    effectiveIssuer,
    effectiveProfile,
    parsedAmount,
    parsedDiscount,
    mode,
    parsedInstallments,
    values.installmentAmountMode,
  ]);

  const handleCloseEmissionDialog = () => {
    close();
    if (queuedBoletoTargets && queuedBoletoTargets.length > 0) {
      const nextTargets = queuedBoletoTargets;
      setQueuedBoletoTargets(null);
      interBatch.startEmission(nextTargets, values.bankAccountId || undefined);
      return;
    }
    if (postEmissionRedirect) {
      const target = postEmissionRedirect;
      setPostEmissionRedirect(null);
      router.push(target);
      router.refresh();
    }
  };

  const handleCloseInterDialog = () => {
    interBatch.close();
    if (postEmissionRedirect) {
      const target = postEmissionRedirect;
      setPostEmissionRedirect(null);
      router.push(target);
      router.refresh();
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startTransition(async () => {
      const payload = {
        clientId: values.clientId,
        contractId: values.contractId,
        description: values.description,
        amount: values.amount,
        unconditionalDiscount: values.unconditionalDiscount || "0",
        competenceDate: `${values.competenceMonth}-01`,
        issueDate: values.issueDate,
        dueDate: values.dueDate,
        installments: mode === "create" ? values.installments : 1,
        installmentAmountMode: values.installmentAmountMode,
        paymentMethod: values.paymentMethod,
        bankAccountId: values.bankAccountId,
        categoryId: values.categoryId,
        costCenterId: values.costCenterId,
        issuerId: values.issuerId,
        issuerServiceProfileId: values.issuerServiceProfileId,
        notes: values.notes,
      };

      if (mode === "create") {
        const result = await createAccountReceivableAction(payload);

        if (!result.success || !result.accountReceivableId) {
          setState(result);
          return;
        }

        const createdIds = result.createdIds ?? [result.accountReceivableId];
        const redirectTarget =
          createdIds.length === 1
            ? appendReturnTo(`/accounts-receivable/${createdIds[0]}`, returnTo)
            : backHref;
        const clientName = selectedClient?.name ?? "Cliente";
        const batchTargets = createdIds.map((id, idx) => ({
          id,
          label:
            createdIds.length > 1
              ? `${clientName} · ${values.description} (${idx + 1}/${createdIds.length})`
              : `${clientName} · ${values.description}`,
          amount:
            installmentPreview[idx]?.amount ??
            (Number.isFinite(parsedAmount) ? parsedAmount.toFixed(2) : "0.00"),
        }));

        if (autoEmitNfse && issuers.length > 0) {
          setPostEmissionRedirect(redirectTarget);
          if (autoEmitBoleto && hasConfiguredInterAccount) {
            setQueuedBoletoTargets(batchTargets);
          }
          startEmission(batchTargets);
          return;
        }

        if (autoEmitBoleto && hasConfiguredInterAccount) {
          setPostEmissionRedirect(redirectTarget);
          interBatch.startEmission(batchTargets, values.bankAccountId || undefined);
          return;
        }

        router.push(redirectTarget);
        router.refresh();
        return;
      }

      if (!accountReceivableId) {
        return;
      }

      const result = await updateAccountReceivableAction(accountReceivableId, {
        description: values.description,
        amount: values.amount,
        dueDate: values.dueDate,
        issuerId: values.issuerId,
        issuerServiceProfileId: values.issuerServiceProfileId,
        bankAccountId: values.bankAccountId,
        categoryId: values.categoryId,
        costCenterId: values.costCenterId,
        paymentMethod: values.paymentMethod,
        unconditionalDiscount: values.unconditionalDiscount || "0",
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
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>
              {mode === "create" ? "Dados do faturamento avulso" : "Dados do título"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {state.errors?.form ? (
              <p className="text-sm text-destructive">{state.errors.form.join(", ")}</p>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="clientId">Cliente</Label>
                <Select
                  value={values.clientId}
                  onValueChange={handleClientChange}
                  disabled={readOnly || mode === "edit"}
                >
                  <SelectTrigger id="clientId" className="w-full">
                    <SelectValue placeholder="Selecione o cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>
                        {client.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {state.errors?.clientId ? (
                  <p className="text-sm text-destructive">{state.errors.clientId.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="contractId">Contrato (opcional)</Label>
                <Select
                  value={values.contractId || "__none__"}
                  onValueChange={(value) =>
                    handleContractChange(value === "__none__" ? "" : value)
                  }
                  disabled={readOnly || mode === "edit" || !values.clientId}
                >
                  <SelectTrigger id="contractId" className="w-full">
                    <SelectValue placeholder="Avulso (sem contrato)" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Avulso (sem contrato)</SelectItem>
                    {clientContracts.map((contract) => (
                      <SelectItem key={contract.id} value={contract.id}>
                        {contract.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="description">Descrição do serviço / cobrança</Label>
                <Input
                  id="description"
                  value={values.description}
                  onChange={(event) => updateField("description", event.target.value)}
                  placeholder="Ex.: Consultoria técnica de implantação ERP"
                  disabled={readOnly}
                  required
                />
                {state.errors?.description ? (
                  <p className="text-sm text-destructive">
                    {state.errors.description.join(", ")}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="amount">
                  {mode === "create" &&
                  parsedInstallments > 1 &&
                  values.installmentAmountMode === "repeat_per_installment"
                    ? "Valor de cada parcela (R$)"
                    : "Valor bruto (R$)"}
                </Label>
                <Input
                  id="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={values.amount}
                  onChange={(event) => updateField("amount", event.target.value)}
                  disabled={readOnly}
                  required
                />
                {state.errors?.amount ? (
                  <p className="text-sm text-destructive">{state.errors.amount.join(", ")}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="unconditionalDiscount">Desconto incondicionado (R$)</Label>
                <Input
                  id="unconditionalDiscount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={values.unconditionalDiscount}
                  onChange={(event) => updateField("unconditionalDiscount", event.target.value)}
                  disabled={readOnly}
                />
                {state.errors?.unconditionalDiscount ? (
                  <p className="text-sm text-destructive">
                    {state.errors.unconditionalDiscount.join(", ")}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="competenceMonth">
                  {mode === "create" && parsedInstallments > 1
                    ? "Competência da 1ª parcela"
                    : "Competência"}
                </Label>
                <Input
                  id="competenceMonth"
                  type="month"
                  value={values.competenceMonth}
                  onChange={(event) => handleCompetenceMonthChange(event.target.value)}
                  disabled={readOnly || mode === "edit"}
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="issueDate">Emissão</Label>
                  <Input
                    id="issueDate"
                    type="date"
                    value={values.issueDate}
                    onChange={(event) => updateField("issueDate", event.target.value)}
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
                    onChange={(event) => updateField("dueDate", event.target.value)}
                    disabled={readOnly}
                    required
                  />
                  {state.errors?.dueDate ? (
                    <p className="text-sm text-destructive">{state.errors.dueDate.join(", ")}</p>
                  ) : null}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {mode === "create" ? (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="size-4 text-primary" />
                Parcelamento (opcional)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="installments">Número de parcelas (1 a 36)</Label>
                  <Input
                    id="installments"
                    type="number"
                    min="1"
                    max="36"
                    value={values.installments}
                    onChange={(event) => updateField("installments", event.target.value)}
                  />
                </div>

                {parsedInstallments > 1 ? (
                  <div className="space-y-2">
                    <Label htmlFor="installmentAmountMode">Regra de valor das parcelas</Label>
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
                        <SelectItem value="split_total">
                          Dividir valor total entre as parcelas
                        </SelectItem>
                        <SelectItem value="repeat_per_installment">
                          Repetir o valor informado em cada parcela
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
            <CardTitle>Classificação financeira e fiscal</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="paymentMethod">Forma de pagamento</Label>
                <Select
                  value={values.paymentMethod || "__default__"}
                  onValueChange={(value) =>
                    updateField("paymentMethod", value === "__default__" ? "" : value)
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger id="paymentMethod" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default__">Herdar padrão do cliente</SelectItem>
                    {PAYMENT_METHOD_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="bankAccountId">Conta bancária</Label>
                <Select
                  value={values.bankAccountId || "__default__"}
                  onValueChange={(value) =>
                    updateField("bankAccountId", value === "__default__" ? "" : value)
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger id="bankAccountId" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default__">Herdar padrão</SelectItem>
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
                <Label htmlFor="categoryId">Categoria DRE (Receita)</Label>
                <Select
                  value={values.categoryId || "__default__"}
                  onValueChange={(value) =>
                    updateField("categoryId", value === "__default__" ? "" : value)
                  }
                  disabled={readOnly}
                >
                  <SelectTrigger id="categoryId" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__default__">Herdar padrão da empresa</SelectItem>
                    {incomeCategories.map((cat) => (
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
                    <SelectValue />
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

              {issuers.length > 0 ? (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="issuerId">Emissor da NFS-e</Label>
                    <Select
                      value={values.issuerId || "__default__"}
                      onValueChange={(value) =>
                        handleIssuerChange(value === "__default__" ? "" : value)
                      }
                      disabled={readOnly}
                    >
                      <SelectTrigger id="issuerId" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__default__">
                          Emissor padrão
                          {defaultIssuer
                            ? ` (${defaultIssuer.tradeName || defaultIssuer.legalName})`
                            : ""}
                        </SelectItem>
                        {issuers.map((issuer) => (
                          <SelectItem key={issuer.id} value={issuer.id}>
                            {issuer.tradeName || issuer.legalName}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="issuerServiceProfileId">Serviço / Tributação</Label>
                    <Select
                      value={values.issuerServiceProfileId || "__default__"}
                      onValueChange={(value) =>
                        handleProfileChange(value === "__default__" ? "" : value)
                      }
                      disabled={readOnly}
                    >
                      <SelectTrigger id="issuerServiceProfileId" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__default__">Tributação padrão do emissor</SelectItem>
                        {availableProfiles.map((profile) => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.name} (LC 116 {profile.nationalServiceCode} · ISS{" "}
                            {Number(profile.issRate).toFixed(2)}%)
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              ) : null}

              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="notes">Observações</Label>
                <Input
                  id="notes"
                  value={values.notes}
                  onChange={(event) => updateField("notes", event.target.value)}
                  disabled={readOnly}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {taxPreview ? (
          <Card className="border-primary/20 bg-primary/[0.03]">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Calculator className="size-4 text-primary" />
                Prévia tributária e valor líquido
                {mode === "create" && parsedInstallments > 1 ? (
                  <span className="text-xs font-normal text-muted-foreground">
                    (por parcela)
                  </span>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border bg-card p-2.5">
                  <p className="text-xs text-muted-foreground">Base de cálculo</p>
                  <p className="font-semibold tabular-nums">
                    {formatCurrency(taxPreview.taxBase)}
                  </p>
                </div>
                <div className="rounded-md border bg-card p-2.5">
                  <p className="text-xs text-muted-foreground">ISS retido</p>
                  <p className="font-semibold tabular-nums">
                    {formatCurrency(taxPreview.vRetIss)}
                  </p>
                </div>
                <div className="rounded-md border bg-card p-2.5">
                  <p className="text-xs text-muted-foreground">Retenções federais + INSS</p>
                  <p className="font-semibold tabular-nums">
                    {formatCurrency(
                      taxPreview.vRetIrrf + taxPreview.vRetCsrf + taxPreview.vRetInss,
                    )}
                  </p>
                </div>
                <div className="rounded-md border border-primary/30 bg-card p-2.5">
                  <p className="text-xs text-primary">Líquido estimado a receber</p>
                  <p className="font-bold text-primary tabular-nums">
                    {formatCurrency(taxPreview.estimatedNetAmount)}
                  </p>
                </div>
              </div>
              {taxPreview.notes.length > 0 ? (
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                  {taxPreview.notes.map((note) => (
                    <li key={note}>• {note}</li>
                  ))}
                </ul>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {mode === "create" && (issuers.length > 0 || hasConfiguredInterAccount) ? (
          <Card>
            <CardContent className="space-y-3 pt-4">
              {issuers.length > 0 ? (
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-primary"
                    checked={autoEmitNfse}
                    onChange={(event) => setAutoEmitNfse(event.target.checked)}
                  />
                  <span>
                    <span className="flex items-center gap-1.5 font-medium">
                      <Sparkles className="size-3.5 text-primary" />
                      Emitir NFS-e automaticamente após criar
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Cria{" "}
                      {parsedInstallments > 1
                        ? `as ${parsedInstallments} parcelas`
                        : "o título"}{" "}
                      e inicia imediatamente a emissão da NFS-e Nacional item a item.
                    </span>
                  </span>
                </label>
              ) : null}

              {hasConfiguredInterAccount ? (
                <label className="flex items-start gap-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-primary"
                    checked={autoEmitBoleto}
                    onChange={(event) => setAutoEmitBoleto(event.target.checked)}
                  />
                  <span>
                    <span className="font-medium">
                      Gerar Boleto + Pix Inter automaticamente após criar
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Registra a cobrança híbrida no Banco Inter pelo valor líquido (já descontando
                      retenções da NFS-e, quando emitida antes).
                    </span>
                  </span>
                </label>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {state.success && mode === "edit" ? (
          <p className="text-sm text-success">Alterações salvas com sucesso.</p>
        ) : null}

        {!readOnly ? (
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={isPending || running || interBatch.running}>
              {isPending
                ? "Salvando..."
                : mode === "create"
                  ? autoEmitNfse || autoEmitBoleto
                    ? parsedInstallments > 1
                      ? `Criar ${parsedInstallments} parcelas e cobrar`
                      : "Criar e cobrar agora"
                    : parsedInstallments > 1
                      ? `Gerar ${parsedInstallments} parcelas`
                      : "Criar título avulso"
                  : "Salvar alterações"}
            </Button>
            <Button variant="outline" asChild>
              <Link href={backHref}>Cancelar</Link>
            </Button>
          </div>
        ) : null}
      </form>

      <NfseEmissionProgressDialog
        open={open}
        items={items}
        running={running}
        onClose={handleCloseEmissionDialog}
        onRetryFailed={retryFailed}
      />

      <InterBoletoProgressDialog
        open={interBatch.open}
        items={interBatch.items}
        running={interBatch.running}
        onClose={handleCloseInterDialog}
        onRetryFailed={interBatch.retryFailed}
      />
    </>
  );
}
