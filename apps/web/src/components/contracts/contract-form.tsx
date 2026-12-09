"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createContractAction,
  deleteContractAction,
  updateContractAction,
} from "@/actions/contracts";
import { linkErpDocumentToOpportunityAction } from "@/actions/crm-opportunity-links";
import { ContractFileField } from "@/components/contracts/contract-file-field";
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
import { uploadContractPdf } from "@/lib/contract-file-upload";
import type { ContractFormInitial, TriStateOverride } from "@/lib/contract-form-initial";
import { appendReturnTo } from "@/lib/return-to";
import { PAYMENT_METHOD_OPTIONS } from "@/schemas/accounts-receivable";
import {
  BILLING_CYCLE_OPTIONS,
  CONTRACT_STATUS_OPTIONS,
  READJUSTMENT_MONTH_OPTIONS,
  READJUSTMENT_OPTIONS,
  type ContractFormState,
} from "@/schemas/contracts";
import type { BankAccountOption } from "@/server/dal/bank-accounts";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { IssuerServiceProfileOption } from "@/server/dal/issuer-service-profiles";
import type { IssuerOption } from "@/server/dal/issuers";

type ClientOption = {
  id: string;
  name: string;
};

type ContractFormValues = ContractFormInitial;

type ContractFormProps = {
  mode: "create" | "edit";
  contractId?: string;
  hasReadjustments?: boolean;
  clients: ClientOption[];
  issuers?: IssuerOption[];
  serviceProfiles?: IssuerServiceProfileOption[];
  bankAccounts?: BankAccountOption[];
  incomeCategories?: FinancialCategoryOption[];
  costCenters?: CostCenterOption[];
  initial?: Partial<ContractFormValues>;
  fileMeta?: {
    fileName: string | null;
    fileUploadedAt: Date | null;
  };
  initialUploadError?: string;
  backHref?: string;
  returnTo?: string;
  crmOpportunityId?: string;
};

const RETENTION_OVERRIDE_OPTIONS: ReadonlyArray<{ value: TriStateOverride; label: string }> = [
  { value: "inherit", label: "Herdar do serviço" },
  { value: "true", label: "Sempre reter" },
  { value: "false", label: "Não reter" },
];

const defaultValues: ContractFormValues = {
  clientId: "",
  name: "",
  description: "",
  originalAmount: "",
  amount: "",
  startDate: "",
  endDate: "",
  termMonths: "",
  dueDay: "10",
  billingCycle: "monthly",
  autoRenew: true,
  hasPenalty: false,
  penaltyTerms: "",
  readjustmentIndex: "",
  readjustmentMonth: "",
  status: "active",
  paymentMethod: "boleto",
  autoEmitNfse: true,
  autoEmitBoleto: true,
  issuerId: "",
  issuerServiceProfileId: "",
  bankAccountId: "",
  categoryId: "",
  costCenterId: "",
  issRetainedOverride: "inherit",
  irrfRetainedOverride: "inherit",
  csrfRetainedOverride: "inherit",
  inssRetainedOverride: "inherit",
};

export function ContractForm({
  mode,
  contractId,
  hasReadjustments = false,
  clients,
  issuers = [],
  serviceProfiles = [],
  bankAccounts = [],
  incomeCategories = [],
  costCenters = [],
  initial,
  fileMeta,
  initialUploadError,
  backHref = "/contracts",
  returnTo,
  crmOpportunityId,
}: ContractFormProps) {
  const router = useRouter();
  const [values, setValues] = useState<ContractFormValues>({
    ...defaultValues,
    ...initial,
  });
  const [state, setState] = useState<ContractFormState>({});
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(initialUploadError ?? null);
  const [isPending, startTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  const defaultIssuer = issuers.find((item) => item.isDefault) ?? issuers[0] ?? null;
  const effectiveIssuerId = values.issuerId || defaultIssuer?.id || "";
  const availableProfiles = effectiveIssuerId
    ? serviceProfiles.filter((profile) => profile.issuerId === effectiveIssuerId)
    : serviceProfiles;

  const updateField = <K extends keyof ContractFormValues>(
    key: K,
    value: ContractFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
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

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    startTransition(async () => {
      setUploadError(null);

      const payload = {
        clientId: values.clientId,
        name: values.name,
        description: values.description,
        originalAmount: values.originalAmount,
        startDate: values.startDate,
        endDate: values.endDate,
        termMonths: values.termMonths,
        dueDay: values.dueDay,
        billingCycle: values.billingCycle,
        autoRenew: values.autoRenew,
        hasPenalty: values.hasPenalty,
        penaltyTerms: values.hasPenalty ? values.penaltyTerms : "",
        readjustmentIndex: values.readjustmentIndex,
        readjustmentMonth: values.readjustmentMonth,
        status: values.status,
        paymentMethod: values.paymentMethod,
        autoEmitNfse: values.autoEmitNfse,
        autoEmitBoleto: values.autoEmitBoleto,
        issuerId: values.issuerId,
        issuerServiceProfileId: values.issuerServiceProfileId,
        bankAccountId: values.bankAccountId,
        categoryId: values.categoryId,
        costCenterId: values.costCenterId,
        issRetainedOverride: values.issRetainedOverride,
        irrfRetainedOverride: values.irrfRetainedOverride,
        csrfRetainedOverride: values.csrfRetainedOverride,
        inssRetainedOverride: values.inssRetainedOverride,
      };

      if (mode === "create") {
        const result = await createContractAction(payload);

        if (!result.success || !result.contractId) {
          setState(result);
          return;
        }

        if (crmOpportunityId) {
          try {
            await linkErpDocumentToOpportunityAction({
              opportunityId: crmOpportunityId,
              targetType: "contract",
              targetId: result.contractId,
            });
          } catch {
            // Vínculo CRM é best-effort; contrato já foi criado com segurança
          }
        }

        const nextHref = appendReturnTo(`/contracts/${result.contractId}`, returnTo);

        if (pendingFile) {
          try {
            await uploadContractPdf(result.contractId, pendingFile);
          } catch (error) {
            const message =
              error instanceof Error
                ? error.message
                : "Contrato criado, mas não foi possível anexar o PDF.";
            const target = new URL(nextHref, "http://localhost");
            target.searchParams.set("uploadError", message);
            router.push(`${target.pathname}${target.search}`);
            return;
          }
        }

        router.push(nextHref);
        return;
      }

      const result = await updateContractAction(contractId!, payload);
      setState(result);
      if (result.success) {
        router.refresh();
      }
    });
  };

  const handleDelete = () => {
    if (!contractId || !window.confirm("Excluir este contrato permanentemente?")) {
      return;
    }

    startDeleteTransition(async () => {
      const result = await deleteContractAction(contractId, backHref);
      setState(result);
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Dados do contrato</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="space-y-2">
            <Label htmlFor="clientId">Cliente</Label>
            <Select
              value={values.clientId}
              onValueChange={(value) => updateField("clientId", value)}
              disabled={mode === "edit" && isPending}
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
              <p className="text-sm text-destructive">{state.errors.clientId[0]}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">Nome</Label>
            <Input
              id="name"
              value={values.name}
              onChange={(event) => updateField("name", event.target.value)}
              required
            />
            {state.errors?.name ? (
              <p className="text-sm text-destructive">{state.errors.name[0]}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descrição na nota fiscal</Label>
            <textarea
              id="description"
              rows={3}
              value={values.description}
              onChange={(event) => updateField("description", event.target.value)}
              placeholder="Ex.: Mensalidade de monitoramento e controle de acesso"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            />
            <p className="text-sm text-muted-foreground">
              Texto que aparecerá na descrição do serviço ao emitir a NFS-e. Se ficar em branco,
              usaremos o nome do contrato.
            </p>
          </div>

          {mode === "edit" && hasReadjustments ? (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="originalAmount">Valor original do contrato (R$)</Label>
                  <Input
                    id="originalAmount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={values.originalAmount}
                    disabled
                    className="bg-muted/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="currentAmount">Valor reajustado atual (R$)</Label>
                  <Input
                    id="currentAmount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={values.amount}
                    disabled
                    className="bg-muted/50"
                  />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Os valores estão protegidos pelo histórico de reajustes. Use o painel{" "}
                <strong className="text-foreground">Valores e reajustes</strong> acima para aplicar
                novos reajustes ou desfazer o mais recente.
              </p>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="billingCycle">Ciclo de cobrança</Label>
                  <Select
                    value={values.billingCycle}
                    onValueChange={(value) =>
                      updateField("billingCycle", value as ContractFormValues["billingCycle"])
                    }
                  >
                    <SelectTrigger id="billingCycle" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {BILLING_CYCLE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="dueDay">Dia de vencimento</Label>
                  <Input
                    id="dueDay"
                    type="number"
                    min="1"
                    max="31"
                    value={values.dueDay}
                    onChange={(event) => updateField("dueDay", event.target.value)}
                    required
                  />
                  {state.errors?.dueDay ? (
                    <p className="text-sm text-destructive">{state.errors.dueDay[0]}</p>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="originalAmount">Valor original do ciclo (R$)</Label>
                <Input
                  id="originalAmount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={values.originalAmount}
                  onChange={(event) => updateField("originalAmount", event.target.value)}
                  required
                />
                {state.errors?.originalAmount ? (
                  <p className="text-sm text-destructive">{state.errors.originalAmount[0]}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {mode === "create"
                      ? "Valor inicial firmado. Reajustes futuros preservam este valor original."
                      : "Sem reajustes lançados: o valor atual acompanha o valor original."}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="billingCycle">Ciclo de cobrança</Label>
                <Select
                  value={values.billingCycle}
                  onValueChange={(value) =>
                    updateField("billingCycle", value as ContractFormValues["billingCycle"])
                  }
                >
                  <SelectTrigger id="billingCycle" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BILLING_CYCLE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="dueDay">Dia de vencimento</Label>
                <Input
                  id="dueDay"
                  type="number"
                  min="1"
                  max="31"
                  value={values.dueDay}
                  onChange={(event) => updateField("dueDay", event.target.value)}
                  required
                />
                {state.errors?.dueDay ? (
                  <p className="text-sm text-destructive">{state.errors.dueDay[0]}</p>
                ) : null}
              </div>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="startDate">Início da vigência</Label>
              <Input
                id="startDate"
                type="date"
                value={values.startDate}
                onChange={(event) => updateField("startDate", event.target.value)}
                required
              />
              {state.errors?.startDate ? (
                <p className="text-sm text-destructive">{state.errors.startDate[0]}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="endDate">Fim da vigência</Label>
              <Input
                id="endDate"
                type="date"
                value={values.endDate}
                onChange={(event) => updateField("endDate", event.target.value)}
              />
              {state.errors?.endDate ? (
                <p className="text-sm text-destructive">{state.errors.endDate[0]}</p>
              ) : null}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={values.autoRenew}
              onChange={(event) => updateField("autoRenew", event.target.checked)}
            />
            <span>Renovação automática após a data de fim da vigência</span>
          </label>

          <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={values.hasPenalty}
                onChange={(event) => updateField("hasPenalty", event.target.checked)}
              />
              <span>Contrato possui cláusula de multa</span>
            </label>

            {values.hasPenalty ? (
              <div className="space-y-2">
                <Label htmlFor="penaltyTerms">Forma e condições da multa (opcional)</Label>
                <textarea
                  id="penaltyTerms"
                  rows={3}
                  value={values.penaltyTerms}
                  onChange={(event) => updateField("penaltyTerms", event.target.value)}
                  placeholder="Ex.: Multa rescisória de 20% sobre as parcelas restantes em caso de cancelamento antes de 12 meses; aviso prévio de 30 dias."
                  className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
                />
                {state.errors?.penaltyTerms ? (
                  <p className="text-sm text-destructive">{state.errors.penaltyTerms[0]}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Campo informativo da cláusula contratual (não altera a multa por atraso dos
                  boletos configurada na conta bancária).
                </p>
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="termMonths">Prazo (meses)</Label>
              <Input
                id="termMonths"
                type="number"
                min="1"
                value={values.termMonths}
                onChange={(event) => updateField("termMonths", event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="readjustmentMonth">Mês de reajuste</Label>
              <Select
                value={values.readjustmentMonth || "none"}
                onValueChange={(value) =>
                  updateField("readjustmentMonth", value === "none" ? "" : value)
                }
              >
                <SelectTrigger id="readjustmentMonth" className="w-full">
                  <SelectValue placeholder="Nenhum" />
                </SelectTrigger>
                <SelectContent>
                  {READJUSTMENT_MONTH_OPTIONS.map((option) => (
                    <SelectItem key={option.value || "none"} value={option.value || "none"}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="readjustmentIndex">Índice de reajuste</Label>
              <Select
                value={values.readjustmentIndex || "none"}
                onValueChange={(value) =>
                  updateField("readjustmentIndex", value === "none" ? "" : value)
                }
              >
                <SelectTrigger id="readjustmentIndex" className="w-full">
                  <SelectValue placeholder="Nenhum" />
                </SelectTrigger>
                <SelectContent>
                  {READJUSTMENT_OPTIONS.map((option) => (
                    <SelectItem key={option.value || "none"} value={option.value || "none"}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="status">Status</Label>
              <Select
                value={values.status}
                onValueChange={(value) =>
                  updateField("status", value as ContractFormValues["status"])
                }
              >
                <SelectTrigger id="status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTRACT_STATUS_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Configuração financeira e cobrança</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="paymentMethod">Forma de pagamento padrão</Label>
              <Select
                value={values.paymentMethod}
                onValueChange={(value) =>
                  updateField("paymentMethod", value as ContractFormValues["paymentMethod"])
                }
              >
                <SelectTrigger id="paymentMethod" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHOD_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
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
              >
                <SelectTrigger id="bankAccountId" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__default__">
                    Herdar (cliente / emissor / conta padrão)
                  </SelectItem>
                  {bankAccounts.map((bank) => (
                    <SelectItem key={bank.id} value={bank.id}>
                      {bank.name}
                      {bank.bankName ? ` · ${bank.bankName}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="categoryId">Categoria DRE (Receita)</Label>
              <Select
                value={values.categoryId || "__default__"}
                onValueChange={(value) =>
                  updateField("categoryId", value === "__default__" ? "" : value)
                }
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
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={values.autoEmitNfse}
                onChange={(event) => updateField("autoEmitNfse", event.target.checked)}
              />
              <span>Emitir NFS-e no faturamento em lote</span>
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={values.autoEmitBoleto}
                onChange={(event) => updateField("autoEmitBoleto", event.target.checked)}
              />
              <span>Gerar boleto / Pix no faturamento em lote</span>
            </label>
          </div>
        </CardContent>
      </Card>

      {issuers.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Configuração fiscal da NFS-e (opcional)</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Defina um emissor, serviço (CNAE/LC 116) ou regras de retenção específicas para este
              contrato. Deixe no padrão para herdar a configuração do emissor e do serviço.
            </p>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="issuerId">Emissor da NFS-e</Label>
                <Select
                  value={values.issuerId || "__default__"}
                  onValueChange={(value) =>
                    handleIssuerChange(value === "__default__" ? "" : value)
                  }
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
                    updateField("issuerServiceProfileId", value === "__default__" ? "" : value)
                  }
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
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="issRetainedOverride">ISS retido</Label>
                <Select
                  value={values.issRetainedOverride}
                  onValueChange={(value) =>
                    updateField("issRetainedOverride", value as TriStateOverride)
                  }
                >
                  <SelectTrigger id="issRetainedOverride" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_OVERRIDE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="irrfRetainedOverride">IRRF retido</Label>
                <Select
                  value={values.irrfRetainedOverride}
                  onValueChange={(value) =>
                    updateField("irrfRetainedOverride", value as TriStateOverride)
                  }
                >
                  <SelectTrigger id="irrfRetainedOverride" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_OVERRIDE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="csrfRetainedOverride">CSRF retida (4,65%)</Label>
                <Select
                  value={values.csrfRetainedOverride}
                  onValueChange={(value) =>
                    updateField("csrfRetainedOverride", value as TriStateOverride)
                  }
                >
                  <SelectTrigger id="csrfRetainedOverride" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_OVERRIDE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="inssRetainedOverride">INSS / CP retido</Label>
                <Select
                  value={values.inssRetainedOverride}
                  onValueChange={(value) =>
                    updateField("inssRetainedOverride", value as TriStateOverride)
                  }
                >
                  <SelectTrigger id="inssRetainedOverride" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RETENTION_OVERRIDE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Contrato físico assinado (PDF)</CardTitle>
        </CardHeader>
        <CardContent>
          <ContractFileField
            mode={mode}
            contractId={contractId}
            fileName={fileMeta?.fileName ?? null}
            fileUploadedAt={fileMeta?.fileUploadedAt ?? null}
            pendingFile={pendingFile}
            onPendingFileChange={setPendingFile}
            disabled={isPending || isDeleting}
          />
        </CardContent>
      </Card>

      {state.errors?.form ? (
        <p className="text-sm text-destructive">{state.errors.form[0]}</p>
      ) : null}

      {state.success ? (
        <p className="text-sm text-success">Contrato salvo com sucesso.</p>
      ) : null}

      {uploadError ? <p className="text-sm text-destructive">{uploadError}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={isPending || isDeleting}>
          {isPending
            ? "Salvando..."
            : mode === "create"
              ? "Criar contrato"
              : "Salvar alterações"}
        </Button>

        <Button variant="outline" asChild>
          <Link href={backHref}>Cancelar</Link>
        </Button>

        {mode === "edit" ? (
          <Button
            type="button"
            variant="destructive"
            disabled={isPending || isDeleting}
            onClick={handleDelete}
          >
            {isDeleting ? "Excluindo..." : "Excluir contrato"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
