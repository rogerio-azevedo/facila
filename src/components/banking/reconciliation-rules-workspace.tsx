"use client";

import {
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  Trash2Icon,
  ZapIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createBankReconciliationRuleAction,
  deleteBankReconciliationRuleAction,
  updateBankReconciliationRuleAction,
} from "@/actions/bank-reconciliation-rules";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  reconciliationRuleDirectionLabels,
  type BankReconciliationRuleFormState,
  type ReconciliationRuleDirection,
} from "@/schemas/bank-reconciliation-rules";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { FinancialCategoryOption } from "@/server/dal/financial-categories";
import type { SupplierOption } from "@/server/dal/suppliers";

export type ReconciliationRuleItem = {
  id: string;
  bankAccountId: string | null;
  matchText: string;
  direction: ReconciliationRuleDirection;
  categoryId: string | null;
  costCenterId: string | null;
  supplierId: string | null;
  autoApply: boolean;
  priority: number;
  isActive: boolean;
};

export type RuleDialogInitialValues = {
  ruleId?: string | null;
  bankAccountId?: string | null;
  matchText?: string;
  direction?: ReconciliationRuleDirection;
  categoryId?: string | null;
  costCenterId?: string | null;
  supplierId?: string | null;
  autoApply?: boolean;
  priority?: number;
  isActive?: boolean;
};

export type BankingAccountSummary = {
  id: string;
  name: string;
};

type ReconciliationRuleDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: RuleDialogInitialValues | null;
  accounts: BankingAccountSummary[];
  categories: FinancialCategoryOption[];
  costCenters: CostCenterOption[];
  suppliers: SupplierOption[];
  onSaved?: (message: string) => void;
};

const NONE_VALUE = "__none__";

export function ReconciliationRuleDialog({
  open,
  onOpenChange,
  initial,
  accounts,
  categories,
  costCenters,
  suppliers,
  onSaved,
}: ReconciliationRuleDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [formState, setFormState] = useState<BankReconciliationRuleFormState>({});

  const [values, setValues] = useState({
    bankAccountId: initial?.bankAccountId ?? "",
    matchText: initial?.matchText ?? "",
    direction: (initial?.direction ?? "debit") as ReconciliationRuleDirection,
    categoryId: initial?.categoryId ?? "",
    costCenterId: initial?.costCenterId ?? "",
    supplierId: initial?.supplierId ?? "",
    autoApply: initial?.autoApply ?? true,
    priority: String(initial?.priority ?? 100),
    isActive: initial?.isActive ?? true,
  });

  const editingId = initial?.ruleId ?? null;

  const filteredCategories = categories.filter((c) =>
    values.direction === "credit" ? c.type === "income" : c.type === "expense",
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormState({});

    startTransition(async () => {
      const payload = {
        bankAccountId: values.bankAccountId || undefined,
        matchText: values.matchText,
        direction: values.direction,
        categoryId: values.categoryId || undefined,
        costCenterId: values.costCenterId || undefined,
        supplierId: values.supplierId || undefined,
        autoApply: values.autoApply,
        priority: Number(values.priority) || 100,
        isActive: values.isActive,
      };

      const result = editingId
        ? await updateBankReconciliationRuleAction(editingId, payload)
        : await createBankReconciliationRuleAction(payload);

      if (!result.success) {
        setFormState(result);
        return;
      }

      onOpenChange(false);
      onSaved?.(
        editingId
          ? "Regra de conciliação atualizada com sucesso."
          : "Regra de conciliação criada com sucesso.",
      );
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {editingId ? "Editar regra de conciliação" : "Nova regra de conciliação"}
          </DialogTitle>
          <DialogDescription>
            Quando o histórico do extrato contiver o texto configurado, o Facila categoriza ou
            concilia o lançamento automaticamente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {formState.errors?.form ? (
            <p className="text-sm text-destructive">{formState.errors.form.join(", ")}</p>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-match-text">Texto contido na descrição do extrato *</Label>
              <Input
                id="rule-match-text"
                required
                value={values.matchText}
                onChange={(e) => setValues((v) => ({ ...v, matchText: e.target.value }))}
                placeholder="Ex.: TARIFA BOLETO, IOF, AMAZON WEB SERVICES, PIX CLIENTE"
              />
              {formState.errors?.matchText ? (
                <p className="text-xs text-destructive">
                  {formState.errors.matchText.join(", ")}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-direction">Direção do lançamento *</Label>
              <Select
                value={values.direction}
                onValueChange={(value: ReconciliationRuleDirection) =>
                  setValues((v) => ({ ...v, direction: value, categoryId: "" }))
                }
              >
                <SelectTrigger id="rule-direction">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="debit">Saída (Débito)</SelectItem>
                  <SelectItem value="credit">Entrada (Crédito)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-bank-account">Conta bancária</Label>
              <Select
                value={values.bankAccountId || NONE_VALUE}
                onValueChange={(value) =>
                  setValues((v) => ({
                    ...v,
                    bankAccountId: value === NONE_VALUE ? "" : value,
                  }))
                }
              >
                <SelectTrigger id="rule-bank-account">
                  <SelectValue placeholder="Todas as contas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Todas as contas</SelectItem>
                  {accounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="rule-category">Categoria DRE</Label>
              <Select
                value={values.categoryId || NONE_VALUE}
                onValueChange={(value) =>
                  setValues((v) => ({
                    ...v,
                    categoryId: value === NONE_VALUE ? "" : value,
                  }))
                }
              >
                <SelectTrigger id="rule-category">
                  <SelectValue placeholder="Selecione a categoria" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>Sem categoria</SelectItem>
                  {filteredCategories.map((cat) => (
                    <SelectItem key={cat.id} value={cat.id}>
                      {cat.code ? `${cat.code} · ${cat.name}` : cat.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rule-cost-center">Centro de custo</Label>
              <Select
                value={values.costCenterId || NONE_VALUE}
                onValueChange={(value) =>
                  setValues((v) => ({
                    ...v,
                    costCenterId: value === NONE_VALUE ? "" : value,
                  }))
                }
              >
                <SelectTrigger id="rule-cost-center">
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

            <div className="space-y-1.5">
              <Label htmlFor="rule-priority">Prioridade (menor executa antes)</Label>
              <Input
                id="rule-priority"
                type="number"
                min={1}
                max={9999}
                value={values.priority}
                onChange={(e) => setValues((v) => ({ ...v, priority: e.target.value }))}
              />
            </div>

            {values.direction === "debit" ? (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="rule-supplier">Fornecedor associado (opcional)</Label>
                <Select
                  value={values.supplierId || NONE_VALUE}
                  onValueChange={(value) =>
                    setValues((v) => ({
                      ...v,
                      supplierId: value === NONE_VALUE ? "" : value,
                    }))
                  }
                >
                  <SelectTrigger id="rule-supplier">
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE_VALUE}>Nenhum</SelectItem>
                    {suppliers.map((sup) => (
                      <SelectItem key={sup.id} value={sup.id}>
                        {sup.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <label className="flex items-start gap-2.5 rounded-md border bg-muted/40 p-3 text-sm sm:col-span-2">
              <input
                type="checkbox"
                checked={values.autoApply}
                onChange={(e) => setValues((v) => ({ ...v, autoApply: e.target.checked }))}
                className="mt-0.5 size-4 rounded border-input accent-primary"
              />
              <span>
                <span className="font-medium text-foreground">
                  Conciliar automaticamente ao importar extrato (OFX ou Inter)
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  Desmarcado: a regra apenas pré-categoriza e aparece como sugestão de 1 clique.
                </span>
              </span>
            </label>

            <label className="flex items-center gap-2 text-sm text-foreground sm:col-span-2">
              <input
                type="checkbox"
                checked={values.isActive}
                onChange={(e) => setValues((v) => ({ ...v, isActive: e.target.checked }))}
                className="size-4 rounded border-input accent-primary"
              />
              Regra ativa
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Salvando..." : editingId ? "Salvar alterações" : "Criar regra"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type ReconciliationRulesWorkspaceProps = {
  rules: ReconciliationRuleItem[];
  accounts: BankingAccountSummary[];
  categories: FinancialCategoryOption[];
  costCenters: CostCenterOption[];
  suppliers: SupplierOption[];
  onFeedback: (feedback: { kind: "success" | "error"; text: string }) => void;
};

export function ReconciliationRulesWorkspace({
  rules,
  accounts,
  categories,
  costCenters,
  suppliers,
  onFeedback,
}: ReconciliationRulesWorkspaceProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [dialogState, setDialogState] = useState<{
    open: boolean;
    key: number;
    initial: RuleDialogInitialValues | null;
  }>({ open: false, key: 0, initial: null });

  const accountMap = new Map(accounts.map((a) => [a.id, a.name]));
  const categoryMap = new Map(
    categories.map((c) => [c.id, c.code ? `${c.code} · ${c.name}` : c.name]),
  );
  const costCenterMap = new Map(
    costCenters.map((c) => [c.id, c.code ? `${c.code} · ${c.name}` : c.name]),
  );

  function openCreate() {
    setDialogState((prev) => ({
      open: true,
      key: prev.key + 1,
      initial: null,
    }));
  }

  function openEdit(rule: ReconciliationRuleItem) {
    setDialogState((prev) => ({
      open: true,
      key: prev.key + 1,
      initial: {
        ruleId: rule.id,
        bankAccountId: rule.bankAccountId,
        matchText: rule.matchText,
        direction: rule.direction,
        categoryId: rule.categoryId,
        costCenterId: rule.costCenterId,
        supplierId: rule.supplierId,
        autoApply: rule.autoApply,
        priority: rule.priority,
        isActive: rule.isActive,
      },
    }));
  }

  function handleDelete(rule: ReconciliationRuleItem) {
    if (!window.confirm(`Deseja excluir a regra "${rule.matchText}"?`)) return;

    startTransition(async () => {
      const result = await deleteBankReconciliationRuleAction(rule.id);
      if (!result.success) {
        onFeedback({
          kind: "error",
          text: result.error ?? "Não foi possível excluir a regra.",
        });
        return;
      }
      onFeedback({ kind: "success", text: `Regra "${rule.matchText}" excluída.` });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">Regras automáticas de conciliação</CardTitle>
          <CardDescription>
            Automatize tarifas bancárias, IOF, assinaturas recorrentes e rendimentos na importação
            de OFX ou extrato do Banco Inter.
          </CardDescription>
        </div>
        <Button size="sm" onClick={openCreate}>
          <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
          Nova regra
        </Button>
      </CardHeader>

      <CardContent>
        {rules.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-12 text-center">
            <SparklesIcon className="mb-3 size-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">
              Nenhuma regra de conciliação cadastrada
            </p>
            <p className="mt-1 max-w-md text-xs text-muted-foreground">
              Crie regras para classificar automaticamente tarifas bancárias, IOF, impostos ou
              recebimentos recorrentes sempre que importar um extrato.
            </p>
            <Button size="sm" className="mt-4" onClick={openCreate}>
              <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
              Criar primeira regra
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Ord.</TableHead>
                  <TableHead>Texto no histórico</TableHead>
                  <TableHead>Direção</TableHead>
                  <TableHead>Conta</TableHead>
                  <TableHead>Categoria DRE</TableHead>
                  <TableHead>Modo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {rule.priority}
                    </TableCell>
                    <TableCell className="font-medium text-foreground">
                      {rule.matchText}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          rule.direction === "credit"
                            ? "bg-success-soft text-success"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {reconciliationRuleDirectionLabels[rule.direction]}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {rule.bankAccountId
                        ? (accountMap.get(rule.bankAccountId) ?? "Conta removida")
                        : "Todas as contas"}
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="text-foreground">
                        {rule.categoryId
                          ? (categoryMap.get(rule.categoryId) ?? "—")
                          : "Sem categoria"}
                      </div>
                      {rule.costCenterId ? (
                        <div className="text-muted-foreground">
                          CC: {costCenterMap.get(rule.costCenterId) ?? "—"}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {rule.autoApply ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                          <ZapIcon className="size-3" aria-hidden="true" />
                          Auto-conciliar
                        </span>
                      ) : (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          Sugestão
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          rule.isActive
                            ? "bg-success-soft text-success"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {rule.isActive ? "Ativa" : "Inativa"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(rule)}
                        >
                          <PencilIcon className="size-3.5" aria-hidden="true" />
                          <span className="sr-only">Editar</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => handleDelete(rule)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2Icon className="size-3.5" aria-hidden="true" />
                          <span className="sr-only">Excluir</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <ReconciliationRuleDialog
        key={dialogState.key}
        open={dialogState.open}
        onOpenChange={(nextOpen) => setDialogState((prev) => ({ ...prev, open: nextOpen }))}
        initial={dialogState.initial}
        accounts={accounts}
        categories={categories}
        costCenters={costCenters}
        suppliers={suppliers}
        onSaved={(message) => onFeedback({ kind: "success", text: message })}
      />
    </Card>
  );
}
