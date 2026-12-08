"use client";

import {
  Building2Icon,
  FolderTreeIcon,
  MailIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SendIcon,
  SparklesIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  runCompanyDunningNowAction,
  testSmtpConnectionAction,
} from "@/actions/billing-communications";
import { updateCompanyProfileAction } from "@/actions/companies";
import { updateCompanyFinanceSettingsAction } from "@/actions/company-finance-settings";
import {
  archiveCostCenterAction,
  createCostCenterAction,
  updateCostCenterAction,
} from "@/actions/cost-centers";
import {
  archiveFinancialCategoryAction,
  createFinancialCategoryAction,
  seedDefaultFinancialCategoriesAction,
  updateFinancialCategoryAction,
} from "@/actions/financial-categories";
import { PageHeader } from "@/components/page-header";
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
import { formatCnpj, formatPhone } from "@/lib/format-document";
import {
  financialCategoryDreGroupLabels,
  financialCategorySystemRoleLabels,
  financialCategoryTypeLabels,
  type FinancialCategoryDreGroup,
  type FinancialCategorySystemRole,
  type FinancialCategoryType,
} from "@/schemas/financial-categories";
import type { CompanyFinanceSettingsDTO } from "@/server/dal/company-finance-settings";

type CategoryItem = {
  id: string;
  parentId: string | null;
  code: string | null;
  name: string;
  type: FinancialCategoryType;
  dreGroup: FinancialCategoryDreGroup;
  systemRole: string | null;
};

type CostCenterItem = {
  id: string;
  code: string | null;
  name: string;
};

type CompanyProfileItem = {
  name: string;
  legalName: string;
  document: string;
  email: string;
  phone: string;
  logoUrl: string;
};

type FinanceSettingsWorkspaceProps = {
  company: CompanyProfileItem | null;
  canManageCompany: boolean;
  categories: CategoryItem[];
  costCenters: CostCenterItem[];
  settings: CompanyFinanceSettingsDTO;
};

type SettingsTab = "categories" | "cost_centers" | "billing_rules" | "company";

const DRE_GROUP_ORDER: FinancialCategoryDreGroup[] = [
  "gross_revenue",
  "deductions",
  "direct_cost",
  "operating_expense",
  "financial_result",
  "taxes",
  "distribution",
];

export function FinanceSettingsWorkspace({
  company,
  canManageCompany,
  categories,
  costCenters,
  settings,
}: FinanceSettingsWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<SettingsTab>("categories");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  // Category modal state
  const [catDialogOpen, setCatDialogOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catForm, setCatForm] = useState<{
    code: string;
    name: string;
    type: FinancialCategoryType;
    dreGroup: FinancialCategoryDreGroup;
    parentId: string;
  }>({
    code: "",
    name: "",
    type: "expense",
    dreGroup: "operating_expense",
    parentId: "",
  });
  const [catError, setCatError] = useState<string | null>(null);

  // Cost center modal state
  const [ccDialogOpen, setCcDialogOpen] = useState(false);
  const [editingCcId, setEditingCcId] = useState<string | null>(null);
  const [ccForm, setCcForm] = useState({ code: "", name: "" });
  const [ccError, setCcError] = useState<string | null>(null);

  // Finance settings form state
  const [settingsForm, setSettingsForm] = useState({
    billingReplyTo: settings.billingReplyTo ?? "",
    billingBccEmails: settings.billingBccEmails.join(", "),
    dunningEnabled: settings.dunningEnabled,
    dunningDaysBefore: settings.dunningDaysBefore.join(", "),
    dunningDaysAfter: settings.dunningDaysAfter.join(", "),
    autoSendOnBatchBilling: settings.autoSendOnBatchBilling,
    defaultRevenueCategoryId: settings.defaultRevenueCategoryId ?? "",
    defaultInterestCategoryId: settings.defaultInterestCategoryId ?? "",
    defaultBankFeeCategoryId: settings.defaultBankFeeCategoryId ?? "",
  });

  // Company profile form state
  const [companyForm, setCompanyForm] = useState<CompanyProfileItem>({
    name: company?.name ?? "",
    legalName: company?.legalName ?? "",
    document: company?.document ? formatCnpj(company.document) : "",
    email: company?.email ?? "",
    phone: company?.phone ? formatPhone(company.phone) : "",
    logoUrl: company?.logoUrl ?? "",
  });

  function openCreateCategory() {
    setEditingCatId(null);
    setCatForm({
      code: "",
      name: "",
      type: "expense",
      dreGroup: "operating_expense",
      parentId: "",
    });
    setCatError(null);
    setCatDialogOpen(true);
  }

  function openEditCategory(cat: CategoryItem) {
    setEditingCatId(cat.id);
    setCatForm({
      code: cat.code ?? "",
      name: cat.name,
      type: cat.type,
      dreGroup: cat.dreGroup,
      parentId: cat.parentId ?? "",
    });
    setCatError(null);
    setCatDialogOpen(true);
  }

  function handleSaveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCatError(null);
    setFeedback(null);

    startTransition(async () => {
      const payload = {
        ...catForm,
        parentId: catForm.parentId || null,
      };
      const result = editingCatId
        ? await updateFinancialCategoryAction(editingCatId, payload)
        : await createFinancialCategoryAction(payload);

      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setCatError(firstErr ?? "Verifique os campos preenchidos.");
        return;
      }

      setCatDialogOpen(false);
      setFeedback({
        kind: "success",
        text: editingCatId ? "Categoria atualizada." : "Categoria criada com sucesso.",
      });
      router.refresh();
    });
  }

  function handleArchiveCategory(cat: CategoryItem) {
    if (!window.confirm(`Deseja arquivar a categoria "${cat.name}"?`)) return;

    setFeedback(null);
    startTransition(async () => {
      const result = await archiveFinancialCategoryAction(cat.id);
      if (!result.success) {
        setFeedback({
          kind: "error",
          text: result.errors?.form?.join(", ") ?? "Não foi possível arquivar.",
        });
        return;
      }
      setFeedback({ kind: "success", text: `Categoria "${cat.name}" arquivada.` });
      router.refresh();
    });
  }

  function handleSeedCategories() {
    setFeedback(null);
    startTransition(async () => {
      const result = await seedDefaultFinancialCategoriesAction();
      if (!result.success) {
        setFeedback({ kind: "error", text: result.error ?? "Erro ao inicializar plano de contas." });
        return;
      }
      setFeedback({
        kind: "success",
        text:
          result.createdCount && result.createdCount > 0
            ? `${result.createdCount} categoria(s) padrão do DRE adicionada(s).`
            : "Todas as categorias padrão do DRE já estão presentes.",
      });
      router.refresh();
    });
  }

  function openCreateCostCenter() {
    setEditingCcId(null);
    setCcForm({ code: "", name: "" });
    setCcError(null);
    setCcDialogOpen(true);
  }

  function openEditCostCenter(cc: CostCenterItem) {
    setEditingCcId(cc.id);
    setCcForm({ code: cc.code ?? "", name: cc.name });
    setCcError(null);
    setCcDialogOpen(true);
  }

  function handleSaveCostCenter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCcError(null);
    setFeedback(null);

    startTransition(async () => {
      const result = editingCcId
        ? await updateCostCenterAction(editingCcId, ccForm)
        : await createCostCenterAction(ccForm);

      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setCcError(firstErr ?? "Verifique os campos preenchidos.");
        return;
      }

      setCcDialogOpen(false);
      setFeedback({
        kind: "success",
        text: editingCcId ? "Centro de custo atualizado." : "Centro de custo criado.",
      });
      router.refresh();
    });
  }

  function handleArchiveCostCenter(cc: CostCenterItem) {
    if (!window.confirm(`Deseja arquivar o centro de custo "${cc.name}"?`)) return;

    setFeedback(null);
    startTransition(async () => {
      const result = await archiveCostCenterAction(cc.id);
      if (!result.success) {
        setFeedback({ kind: "error", text: "Não foi possível arquivar o centro de custo." });
        return;
      }
      setFeedback({ kind: "success", text: `Centro de custo "${cc.name}" arquivado.` });
      router.refresh();
    });
  }

  function handleSaveFinanceSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const result = await updateCompanyFinanceSettingsAction({
        billingReplyTo: settingsForm.billingReplyTo,
        billingBccEmails: settingsForm.billingBccEmails,
        dunningEnabled: settingsForm.dunningEnabled,
        dunningDaysBefore: settingsForm.dunningDaysBefore,
        dunningDaysAfter: settingsForm.dunningDaysAfter,
        autoSendOnBatchBilling: settingsForm.autoSendOnBatchBilling,
        defaultRevenueCategoryId: settingsForm.defaultRevenueCategoryId || null,
        defaultInterestCategoryId: settingsForm.defaultInterestCategoryId || null,
        defaultBankFeeCategoryId: settingsForm.defaultBankFeeCategoryId || null,
      });

      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setFeedback({ kind: "error", text: firstErr ?? "Verifique os dados da configuração." });
        return;
      }

      setFeedback({ kind: "success", text: "Configurações financeiras salvas com sucesso." });
      router.refresh();
    });
  }

  function handleSaveCompanyProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);

    startTransition(async () => {
      const result = await updateCompanyProfileAction(companyForm);
      if (!result.success) {
        const firstErr = Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)[0];
        setFeedback({ kind: "error", text: firstErr ?? "Verifique os dados da empresa." });
        return;
      }

      setFeedback({ kind: "success", text: "Dados da empresa atualizados com sucesso." });
      router.refresh();
    });
  }

  const incomeCategories = categories.filter((c) => c.type === "income");
  const expenseCategories = categories.filter((c) => c.type === "expense");

  const tabs: Array<{ id: SettingsTab; label: string; icon: typeof FolderTreeIcon }> = [
    { id: "categories", label: "Plano de Contas (DRE)", icon: FolderTreeIcon },
    { id: "cost_centers", label: "Centros de Custo", icon: TagIcon },
    { id: "billing_rules", label: "Régua & E-mails", icon: MailIcon },
    { id: "company", label: "Dados da Empresa", icon: Building2Icon },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Configurações financeiras"
        description="Estruture o Plano de Contas do DRE, centros de custo, régua de cobrança e identidade da empresa."
      />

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

      <div className="flex flex-wrap gap-2 border-b pb-3">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <Button
              key={tab.id}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              onClick={() => {
                setActiveTab(tab.id);
                setFeedback(null);
              }}
            >
              <tab.icon className="mr-1.5 size-4" aria-hidden="true" />
              {tab.label}
            </Button>
          );
        })}
      </div>

      {activeTab === "categories" ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Plano de Contas Gerencial (DRE)</CardTitle>
              <CardDescription>
                Cada categoria define o grupo onde receitas e despesas aparecem no DRE.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={handleSeedCategories}
              >
                <SparklesIcon className="mr-1.5 size-4" aria-hidden="true" />
                Carregar plano padrão
              </Button>
              <Button type="button" size="sm" onClick={openCreateCategory}>
                <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
                Nova categoria
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  Nenhuma categoria financeira cadastrada
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Clique abaixo para inicializar o Plano de Contas Gerencial Brasileiro pronto para o
                  DRE.
                </p>
                <Button
                  className="mt-4"
                  size="sm"
                  disabled={isPending}
                  onClick={handleSeedCategories}
                >
                  <SparklesIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Inicializar Plano de Contas DRE
                </Button>
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-24">Código</TableHead>
                      <TableHead>Categoria</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Grupo DRE</TableHead>
                      <TableHead className="w-24 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {categories.map((cat) => (
                      <TableRow key={cat.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {cat.code ?? "—"}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium text-foreground">{cat.name}</div>
                          {cat.systemRole ? (
                            <span className="mt-0.5 inline-block rounded bg-accent px-1.5 py-0.5 text-[10px] font-medium text-accent-foreground">
                              Sistema:{" "}
                              {financialCategorySystemRoleLabels[
                                cat.systemRole as FinancialCategorySystemRole
                              ] ?? cat.systemRole}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                              cat.type === "income"
                                ? "bg-success-soft text-success"
                                : "bg-warning-soft text-warning"
                            }`}
                          >
                            {financialCategoryTypeLabels[cat.type]}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {financialCategoryDreGroupLabels[cat.dreGroup]}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Editar categoria"
                              onClick={() => openEditCategory(cat)}
                            >
                              <PencilIcon className="size-4" aria-hidden="true" />
                            </Button>
                            {!cat.systemRole ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Arquivar categoria"
                                disabled={isPending}
                                onClick={() => handleArchiveCategory(cat)}
                              >
                                <Trash2Icon className="size-4 text-destructive" aria-hidden="true" />
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "cost_centers" ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Centros de Custo</CardTitle>
              <CardDescription>
                Separe receitas e despesas por projeto, departamento ou unidade de negócio no DRE.
              </CardDescription>
            </div>
            <Button type="button" size="sm" onClick={openCreateCostCenter}>
              <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
              Novo centro de custo
            </Button>
          </CardHeader>
          <CardContent>
            {costCenters.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                Nenhum centro de custo cadastrado ainda.
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-32">Código</TableHead>
                      <TableHead>Nome</TableHead>
                      <TableHead className="w-24 text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {costCenters.map((cc) => (
                      <TableRow key={cc.id}>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {cc.code ?? "—"}
                        </TableCell>
                        <TableCell className="font-medium text-foreground">{cc.name}</TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Editar"
                              onClick={() => openEditCostCenter(cc)}
                            >
                              <PencilIcon className="size-4" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Arquivar"
                              disabled={isPending}
                              onClick={() => handleArchiveCostCenter(cc)}
                            >
                              <Trash2Icon className="size-4 text-destructive" aria-hidden="true" />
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
        </Card>
      ) : null}

      {activeTab === "billing_rules" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Régua de Cobrança, E-mails e Categorias Padrão</CardTitle>
            <CardDescription>
              Defina cópias (BCC), endereço de resposta (Reply-To), automação de avisos via Zoho
              Mail SMTP e mapeamentos padrão do sistema.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveFinanceSettings} className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-reply-to">Reply-To dos e-mails financeiros</Label>
                  <Input
                    id="settings-reply-to"
                    type="email"
                    value={settingsForm.billingReplyTo}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, billingReplyTo: e.target.value }))
                    }
                    placeholder="financeiro@empresa.com.br"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-bcc">E-mails em cópia oculta (BCC)</Label>
                  <Input
                    id="settings-bcc"
                    value={settingsForm.billingBccEmails}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, billingBccEmails: e.target.value }))
                    }
                    placeholder="Separe por vírgula: socio@empresa.com.br, ..."
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-days-before">Avisos antes do vencimento (dias)</Label>
                  <Input
                    id="settings-days-before"
                    value={settingsForm.dunningDaysBefore}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, dunningDaysBefore: e.target.value }))
                    }
                    placeholder="Ex.: 3"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-days-after">Avisos após vencimento (dias)</Label>
                  <Input
                    id="settings-days-after"
                    value={settingsForm.dunningDaysAfter}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, dunningDaysAfter: e.target.value }))
                    }
                    placeholder="Ex.: 3, 7, 15"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-rev-cat">Categoria padrão de receita</Label>
                  <Select
                    value={settingsForm.defaultRevenueCategoryId || "none"}
                    onValueChange={(value) =>
                      setSettingsForm((s) => ({
                        ...s,
                        defaultRevenueCategoryId: value === "none" ? "" : value,
                      }))
                    }
                  >
                    <SelectTrigger id="settings-rev-cat">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Usar padrão do sistema</SelectItem>
                      {incomeCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.code ? `${cat.code} · ` : ""}
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-int-cat">Categoria padrão de juros/multa recebidos</Label>
                  <Select
                    value={settingsForm.defaultInterestCategoryId || "none"}
                    onValueChange={(value) =>
                      setSettingsForm((s) => ({
                        ...s,
                        defaultInterestCategoryId: value === "none" ? "" : value,
                      }))
                    }
                  >
                    <SelectTrigger id="settings-int-cat">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Usar padrão do sistema</SelectItem>
                      {incomeCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.code ? `${cat.code} · ` : ""}
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="settings-fee-cat">Categoria padrão de tarifas bancárias</Label>
                  <Select
                    value={settingsForm.defaultBankFeeCategoryId || "none"}
                    onValueChange={(value) =>
                      setSettingsForm((s) => ({
                        ...s,
                        defaultBankFeeCategoryId: value === "none" ? "" : value,
                      }))
                    }
                  >
                    <SelectTrigger id="settings-fee-cat">
                      <SelectValue placeholder="Selecione..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Usar padrão do sistema</SelectItem>
                      {expenseCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.code ? `${cat.code} · ` : ""}
                          {cat.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2 rounded-md border bg-muted/30 p-3">
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={settingsForm.dunningEnabled}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, dunningEnabled: e.target.checked }))
                    }
                    className="size-4 rounded border-input accent-primary"
                  />
                  Habilitar régua automática de cobrança (lembretes de vencimento e atraso)
                </label>

                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={settingsForm.autoSendOnBatchBilling}
                    onChange={(e) =>
                      setSettingsForm((s) => ({ ...s, autoSendOnBatchBilling: e.target.checked }))
                    }
                    className="size-4 rounded border-input accent-primary"
                  />
                  Sugerir disparo automático de e-mails após emissão em lote
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Salvando..." : "Salvar configurações"}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => {
                    setFeedback(null);
                    startTransition(async () => {
                      const res = await testSmtpConnectionAction();
                      setFeedback({
                        kind: res.success ? "success" : "error",
                        text: res.message,
                      });
                    });
                  }}
                >
                  <SendIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Testar SMTP (Zoho)
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => {
                    setFeedback(null);
                    startTransition(async () => {
                      const res = await runCompanyDunningNowAction();
                      setFeedback({
                        kind: res.success ? "success" : "error",
                        text: res.message,
                      });
                      router.refresh();
                    });
                  }}
                >
                  <PlayIcon className="mr-1.5 size-4" aria-hidden="true" />
                  Executar régua agora
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "company" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dados Institucionais da Empresa</CardTitle>
            <CardDescription>
              Essas informações identificam sua empresa no Portal Público de 2ª Via e nos e-mails
              enviados aos clientes.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveCompanyProfile} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="company-name">Nome fantasia / exibição *</Label>
                  <Input
                    id="company-name"
                    required
                    disabled={!canManageCompany}
                    value={companyForm.name}
                    onChange={(e) => setCompanyForm((c) => ({ ...c, name: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-legal">Razão social</Label>
                  <Input
                    id="company-legal"
                    disabled={!canManageCompany}
                    value={companyForm.legalName}
                    onChange={(e) => setCompanyForm((c) => ({ ...c, legalName: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-document">CNPJ</Label>
                  <Input
                    id="company-document"
                    disabled={!canManageCompany}
                    value={companyForm.document}
                    onChange={(e) =>
                      setCompanyForm((c) => ({ ...c, document: formatCnpj(e.target.value) }))
                    }
                    placeholder="00.000.000/0000-00"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-phone">Telefone / WhatsApp</Label>
                  <Input
                    id="company-phone"
                    disabled={!canManageCompany}
                    value={companyForm.phone}
                    onChange={(e) =>
                      setCompanyForm((c) => ({ ...c, phone: formatPhone(e.target.value) }))
                    }
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-email">E-mail de contato</Label>
                  <Input
                    id="company-email"
                    type="email"
                    disabled={!canManageCompany}
                    value={companyForm.email}
                    onChange={(e) => setCompanyForm((c) => ({ ...c, email: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-logo">URL do logotipo (opcional)</Label>
                  <Input
                    id="company-logo"
                    type="url"
                    disabled={!canManageCompany}
                    value={companyForm.logoUrl}
                    onChange={(e) => setCompanyForm((c) => ({ ...c, logoUrl: e.target.value }))}
                    placeholder="https://..."
                  />
                </div>
              </div>

              {canManageCompany ? (
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Salvando..." : "Salvar dados da empresa"}
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Apenas administradores podem editar os dados institucionais da empresa.
                </p>
              )}
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Dialog de Categoria Financeira */}
      <Dialog open={catDialogOpen} onOpenChange={setCatDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingCatId ? "Editar categoria" : "Nova categoria DRE"}</DialogTitle>
            <DialogDescription>
              Defina o tipo e o grupo do DRE onde os lançamentos serão consolidados.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCategory} className="space-y-4">
            {catError ? <p className="text-sm text-destructive">{catError}</p> : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cat-code">Código</Label>
                <Input
                  id="cat-code"
                  value={catForm.code}
                  onChange={(e) => setCatForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="4.6"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cat-name">Nome *</Label>
                <Input
                  id="cat-name"
                  required
                  value={catForm.name}
                  onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cat-type">Tipo</Label>
                <Select
                  value={catForm.type}
                  onValueChange={(value: FinancialCategoryType) =>
                    setCatForm((f) => ({
                      ...f,
                      type: value,
                      dreGroup: value === "income" ? "gross_revenue" : "operating_expense",
                    }))
                  }
                >
                  <SelectTrigger id="cat-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="income">Receita</SelectItem>
                    <SelectItem value="expense">Despesa</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-dre-group">Grupo DRE</Label>
                <Select
                  value={catForm.dreGroup}
                  onValueChange={(value: FinancialCategoryDreGroup) =>
                    setCatForm((f) => ({ ...f, dreGroup: value }))
                  }
                >
                  <SelectTrigger id="cat-dre-group">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DRE_GROUP_ORDER.map((group) => (
                      <SelectItem key={group} value={group}>
                        {financialCategoryDreGroupLabels[group]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCatDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog de Centro de Custo */}
      <Dialog open={ccDialogOpen} onOpenChange={setCcDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingCcId ? "Editar centro de custo" : "Novo centro de custo"}
            </DialogTitle>
            <DialogDescription>
              Use centros de custo para analisar lucratividade por equipe, filial ou projeto.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCostCenter} className="space-y-4">
            {ccError ? <p className="text-sm text-destructive">{ccError}</p> : null}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="cc-code">Código</Label>
                <Input
                  id="cc-code"
                  value={ccForm.code}
                  onChange={(e) => setCcForm((f) => ({ ...f, code: e.target.value }))}
                  placeholder="CC-01"
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cc-name">Nome *</Label>
                <Input
                  id="cc-name"
                  required
                  value={ccForm.name}
                  onChange={(e) => setCcForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCcDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
