"use client";

import {
  ArchiveIcon,
  BarChart3Icon,
  CalendarRangeIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  PackageCheckIcon,
  TrendingUpIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useState } from "react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatCurrency } from "@/lib/format-currency";
import {
  DRE_GROUP_LABELS,
  formatMonthShortPt,
  type DreCascadeTotals,
  type DreReportDTO,
} from "@/lib/reports-math";
import type { FinancialCategoryDreGroup } from "@/schemas/financial-categories";
import type { CostCenterOption } from "@/server/dal/cost-centers";
import type { AccountantPackPreviewDTO } from "@/server/reports/accountant-pack";
import type { CashFlowReportDTO } from "@/server/reports/cash-flow";

export type ReportsTab = "dre" | "cashflow" | "accountant";

type ReportsWorkspaceProps = {
  activeTab: ReportsTab;
  dreReport: DreReportDTO | null;
  cashFlowReport: CashFlowReportDTO | null;
  accountantPreview: AccountantPackPreviewDTO | null;
  costCenters: CostCenterOption[];
};

const ALL_CC_VALUE = "__all__";

const DRE_CASCADE_SECTIONS: Array<{
  group: FinancialCategoryDreGroup;
  subtotalAfter?: {
    key: keyof DreCascadeTotals;
    label: string;
    highlight?: boolean;
  };
}> = [
  { group: "gross_revenue" },
  {
    group: "deductions",
    subtotalAfter: { key: "netRevenue", label: "(=) Receita Líquida" },
  },
  {
    group: "direct_cost",
    subtotalAfter: { key: "grossMargin", label: "(=) Margem Bruta" },
  },
  {
    group: "operating_expense",
    subtotalAfter: { key: "ebitda", label: "(=) EBITDA", highlight: true },
  },
  {
    group: "financial_result",
    subtotalAfter: { key: "operatingResult", label: "(=) Resultado Operacional" },
  },
  {
    group: "taxes",
    subtotalAfter: { key: "netProfit", label: "(=) Lucro Líquido", highlight: true },
  },
  {
    group: "distribution",
    subtotalAfter: { key: "finalResult", label: "(=) Resultado Final", highlight: true },
  },
];

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value.toFixed(1).replace(".", ",")}%`;
}

function amountColor(val: number): string {
  if (val > 0) return "text-success";
  if (val < 0) return "text-destructive";
  return "text-muted-foreground";
}

export function ReportsWorkspace({
  activeTab,
  dreReport,
  cashFlowReport,
  accountantPreview,
  costCenters,
}: ReportsWorkspaceProps) {
  const router = useRouter();

  // DRE controls
  const [dreFrom, setDreFrom] = useState(dreReport?.from ?? "");
  const [dreTo, setDreTo] = useState(dreReport?.to ?? "");
  const [dreBasis, setDreBasis] = useState<"accrual" | "cash">(
    dreReport?.basis ?? "accrual",
  );
  const [dreCostCenterId, setDreCostCenterId] = useState(dreReport?.costCenterId ?? "");
  const [dreMatrixMode, setDreMatrixMode] = useState(false);

  // Cash flow controls
  const [cfFrom, setCfFrom] = useState(cashFlowReport?.from ?? "");
  const [cfTo, setCfTo] = useState(cashFlowReport?.to ?? "");

  // Accountant pack controls
  const [packMonth, setPackMonth] = useState(accountantPreview?.month ?? "");

  function switchTab(nextTab: ReportsTab) {
    router.push(`/reports?tab=${nextTab}`);
  }

  function applyDreFilters(overrides?: {
    from?: string;
    to?: string;
    basis?: "accrual" | "cash";
    costCenterId?: string;
  }) {
    const params = new URLSearchParams();
    params.set("tab", "dre");
    params.set("basis", overrides?.basis ?? dreBasis);
    const fr = overrides?.from ?? dreFrom;
    const to = overrides?.to ?? dreTo;
    const cc = overrides?.costCenterId !== undefined ? overrides.costCenterId : dreCostCenterId;
    if (fr) params.set("from", fr);
    if (to) params.set("to", to);
    if (cc) params.set("costCenterId", cc);
    router.push(`/reports?${params.toString()}`);
  }

  function applyCashFlowFilters(overrides?: { from?: string; to?: string }) {
    const params = new URLSearchParams();
    params.set("tab", "cashflow");
    const fr = overrides?.from ?? cfFrom;
    const to = overrides?.to ?? cfTo;
    if (fr) params.set("from", fr);
    if (to) params.set("to", to);
    router.push(`/reports?${params.toString()}`);
  }

  function applyPackMonth(nextMonth: string) {
    setPackMonth(nextMonth);
    if (/^\d{4}-\d{2}$/.test(nextMonth)) {
      router.push(`/reports?tab=accountant&month=${nextMonth}`);
    }
  }

  const dreCsvHref = dreReport
    ? `/api/reports/dre.csv?from=${encodeURIComponent(dreReport.from)}&to=${encodeURIComponent(dreReport.to)}&basis=${dreReport.basis}${dreReport.costCenterId ? `&costCenterId=${encodeURIComponent(dreReport.costCenterId)}` : ""}`
    : "#";

  const accountantZipHref = accountantPreview
    ? `/api/reports/accountant-pack?month=${encodeURIComponent(accountantPreview.month)}`
    : "#";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Central de Relatórios"
        description="DRE Gerencial (Competência × Caixa), Fluxo de Caixa projetado e Pacote do Contador (ZIP)."
      />

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          type="button"
          size="sm"
          variant={activeTab === "dre" ? "default" : "outline"}
          onClick={() => switchTab("dre")}
        >
          <BarChart3Icon className="mr-1.5 size-4" aria-hidden="true" />
          DRE Gerencial
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeTab === "cashflow" ? "default" : "outline"}
          onClick={() => switchTab("cashflow")}
        >
          <TrendingUpIcon className="mr-1.5 size-4" aria-hidden="true" />
          Fluxo de Caixa
        </Button>

        <Button
          type="button"
          size="sm"
          variant={activeTab === "accountant" ? "default" : "outline"}
          onClick={() => switchTab("accountant")}
        >
          <ArchiveIcon className="mr-1.5 size-4" aria-hidden="true" />
          Pacote do Contador (ZIP)
        </Button>
      </div>

      {/* ABA 1: DRE GERENCIAL */}
      {activeTab === "dre" && dreReport ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="pt-4">
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyDreFilters();
                }}
              >
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Regime</Label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant={dreBasis === "accrual" ? "default" : "outline"}
                      onClick={() => {
                        setDreBasis("accrual");
                        applyDreFilters({ basis: "accrual" });
                      }}
                    >
                      Competência
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={dreBasis === "cash" ? "default" : "outline"}
                      onClick={() => {
                        setDreBasis("cash");
                        applyDreFilters({ basis: "cash" });
                      }}
                    >
                      Caixa
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="dre-from" className="text-xs text-muted-foreground">
                    De
                  </Label>
                  <Input
                    id="dre-from"
                    type="date"
                    value={dreFrom}
                    onChange={(e) => setDreFrom(e.target.value)}
                    className="h-9 w-36 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="dre-to" className="text-xs text-muted-foreground">
                    Até
                  </Label>
                  <Input
                    id="dre-to"
                    type="date"
                    value={dreTo}
                    onChange={(e) => setDreTo(e.target.value)}
                    className="h-9 w-36 text-xs"
                  />
                </div>

                <div className="min-w-[180px] space-y-1">
                  <Label htmlFor="dre-cc" className="text-xs text-muted-foreground">
                    Centro de custo
                  </Label>
                  <Select
                    value={dreCostCenterId || ALL_CC_VALUE}
                    onValueChange={(value) => {
                      const next = value === ALL_CC_VALUE ? "" : value;
                      setDreCostCenterId(next);
                      applyDreFilters({ costCenterId: next });
                    }}
                  >
                    <SelectTrigger id="dre-cc" className="h-9 text-xs">
                      <SelectValue placeholder="Todos" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_CC_VALUE}>Todos os centros</SelectItem>
                      {costCenters.map((cc) => (
                        <SelectItem key={cc.id} value={cc.id}>
                          {cc.code ? `${cc.code} · ${cc.name}` : cc.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <Button type="submit" size="sm" variant="secondary" className="h-9">
                  Aplicar
                </Button>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={dreMatrixMode ? "default" : "outline"}
                    onClick={() => setDreMatrixMode((v) => !v)}
                  >
                    <CalendarRangeIcon className="mr-1.5 size-4" aria-hidden="true" />
                    {dreMatrixMode ? "Ver Resumo" : "Matriz Mensal"}
                  </Button>

                  <Button size="sm" variant="outline" asChild>
                    <a href={dreCsvHref}>
                      <DownloadIcon className="mr-1.5 size-4" aria-hidden="true" />
                      Exportar CSV
                    </a>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* KPIs do DRE */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Receita Líquida
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
                  {formatCurrency(dreReport.totals.netRevenue)}
                </p>
                <p className="text-xs text-muted-foreground">
                  AV: {formatPercent(dreReport.verticalAnalysis.netRevenue)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Margem Bruta
                </p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${amountColor(dreReport.totals.grossMargin)}`}
                >
                  {formatCurrency(dreReport.totals.grossMargin)}
                </p>
                <p className="text-xs text-muted-foreground">
                  AV: {formatPercent(dreReport.verticalAnalysis.grossMargin)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">EBITDA</p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${amountColor(dreReport.totals.ebitda)}`}
                >
                  {formatCurrency(dreReport.totals.ebitda)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Margem EBITDA: {formatPercent(dreReport.verticalAnalysis.ebitda)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Lucro Líquido
                </p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${amountColor(dreReport.totals.netProfit)}`}
                >
                  {formatCurrency(dreReport.totals.netProfit)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Margem Líquida: {formatPercent(dreReport.verticalAnalysis.netProfit)}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Tabela DRE Cascata / Matriz */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Demonstrativo de Resultado —{" "}
                {dreReport.basis === "cash" ? "Regime de Caixa" : "Regime de Competência"}
              </CardTitle>
              <CardDescription>
                {dreReport.basis === "cash"
                  ? "Considera lançamentos bancários efetivados (exclui saldo inicial, transferências e ignorados)."
                  : "Considera títulos de Contas a Receber e Contas a Pagar pela data de competência."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[260px]">Estrutura DRE</TableHead>
                      {dreMatrixMode
                        ? dreReport.months.map((m) => (
                            <TableHead
                              key={m}
                              className="whitespace-nowrap text-right font-mono text-xs"
                            >
                              {formatMonthShortPt(m)}
                            </TableHead>
                          ))
                        : null}
                      <TableHead className="whitespace-nowrap text-right">
                        Total Período
                      </TableHead>
                      <TableHead className="w-24 whitespace-nowrap text-right">AV %</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {DRE_CASCADE_SECTIONS.map((section) => {
                      const groupLines = dreReport.lines.filter(
                        (l) => l.dreGroup === section.group,
                      );
                      const groupTotal = groupLines.reduce((sum, l) => sum + l.total, 0);

                      return (
                        <Fragment key={section.group}>
                          <TableRow className="bg-muted/40">
                            <TableCell
                              colSpan={dreMatrixMode ? dreReport.months.length + 3 : 3}
                              className="py-2 text-xs font-semibold tracking-wide text-foreground uppercase"
                            >
                              {DRE_GROUP_LABELS[section.group]}
                            </TableCell>
                          </TableRow>

                          {groupLines.length === 0 ? (
                            <TableRow>
                              <TableCell
                                colSpan={dreMatrixMode ? dreReport.months.length + 3 : 3}
                                className="py-2 pl-6 text-xs text-muted-foreground"
                              >
                                Sem movimentação no período ({formatCurrency(groupTotal)})
                              </TableCell>
                            </TableRow>
                          ) : (
                            groupLines.map((line) => (
                              <TableRow key={line.key}>
                                <TableCell className="py-2 pl-6 text-sm">
                                  {line.code ? (
                                    <span className="mr-1.5 font-mono text-xs text-muted-foreground">
                                      {line.code}
                                    </span>
                                  ) : null}
                                  {line.name}
                                </TableCell>
                                {dreMatrixMode
                                  ? dreReport.months.map((m) => {
                                      const mv = line.byMonth[m] ?? 0;
                                      return (
                                        <TableCell
                                          key={m}
                                          className={`py-2 text-right font-mono text-xs tabular-nums ${
                                            mv === 0
                                              ? "text-muted-foreground/50"
                                              : amountColor(mv)
                                          }`}
                                        >
                                          {mv === 0 ? "—" : formatCurrency(mv)}
                                        </TableCell>
                                      );
                                    })
                                  : null}
                                <TableCell
                                  className={`py-2 text-right font-mono text-sm tabular-nums ${amountColor(line.total)}`}
                                >
                                  {formatCurrency(line.total)}
                                </TableCell>
                                <TableCell className="py-2 text-right font-mono text-xs text-muted-foreground tabular-nums">
                                  {formatPercent(line.verticalPercent)}
                                </TableCell>
                              </TableRow>
                            ))
                          )}

                          {section.subtotalAfter ? (
                            <TableRow
                              className={
                                section.subtotalAfter.highlight
                                  ? "border-y-2 border-primary/20 bg-accent/50 font-semibold"
                                  : "bg-muted/25 font-semibold"
                              }
                            >
                              <TableCell className="py-2.5 text-sm text-foreground">
                                {section.subtotalAfter.label}
                              </TableCell>
                              {dreMatrixMode
                                ? dreReport.months.map((m) => {
                                    const mv =
                                      dreReport.totalsByMonth[m]?.[
                                        section.subtotalAfter!.key
                                      ] ?? 0;
                                    return (
                                      <TableCell
                                        key={m}
                                        className={`py-2.5 text-right font-mono text-xs tabular-nums ${amountColor(mv)}`}
                                      >
                                        {formatCurrency(mv)}
                                      </TableCell>
                                    );
                                  })
                                : null}
                              <TableCell
                                className={`py-2.5 text-right font-mono text-sm tabular-nums ${amountColor(
                                  dreReport.totals[section.subtotalAfter.key],
                                )}`}
                              >
                                {formatCurrency(
                                  dreReport.totals[section.subtotalAfter.key],
                                )}
                              </TableCell>
                              <TableCell className="py-2.5 text-right font-mono text-xs text-muted-foreground tabular-nums">
                                {formatPercent(
                                  dreReport.verticalAnalysis[section.subtotalAfter.key],
                                )}
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ABA 2: FLUXO DE CAIXA */}
      {activeTab === "cashflow" && cashFlowReport ? (
        <div className="space-y-4">
          <Card>
            <CardContent className="pt-4">
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  applyCashFlowFilters();
                }}
              >
                <div className="space-y-1">
                  <Label htmlFor="cf-from" className="text-xs text-muted-foreground">
                    De
                  </Label>
                  <Input
                    id="cf-from"
                    type="date"
                    value={cfFrom}
                    onChange={(e) => setCfFrom(e.target.value)}
                    className="h-9 w-36 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cf-to" className="text-xs text-muted-foreground">
                    Até
                  </Label>
                  <Input
                    id="cf-to"
                    type="date"
                    value={cfTo}
                    onChange={(e) => setCfTo(e.target.value)}
                    className="h-9 w-36 text-xs"
                  />
                </div>
                <Button type="submit" size="sm" variant="secondary" className="h-9">
                  Atualizar período
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Saldo Anterior
                </p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
                  {formatCurrency(cashFlowReport.openingBalance)}
                </p>
                <p className="text-xs text-muted-foreground">Posição antes do período</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Entradas Totais
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-success tabular-nums">
                  {formatCurrency(
                    cashFlowReport.totals.realizedInflow +
                      cashFlowReport.totals.projectedInflow,
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Real.: {formatCurrency(cashFlowReport.totals.realizedInflow)} · Proj.:{" "}
                  {formatCurrency(cashFlowReport.totals.projectedInflow)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Saídas Totais
                </p>
                <p className="mt-1 font-mono text-xl font-bold text-destructive tabular-nums">
                  {formatCurrency(
                    cashFlowReport.totals.realizedOutflow +
                      cashFlowReport.totals.projectedOutflow,
                  )}
                </p>
                <p className="text-xs text-muted-foreground">
                  Real.: {formatCurrency(cashFlowReport.totals.realizedOutflow)} · Proj.:{" "}
                  {formatCurrency(cashFlowReport.totals.projectedOutflow)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-medium text-muted-foreground uppercase">
                  Saldo Acumulado Projetado
                </p>
                <p
                  className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                    cashFlowReport.endingBalance < 0 ? "text-destructive" : "text-primary"
                  }`}
                >
                  {formatCurrency(cashFlowReport.endingBalance)}
                </p>
                <p className="text-xs text-muted-foreground">Ao final do período</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Fluxo de Caixa Mensal (Realizado × Projetado)
              </CardTitle>
              <CardDescription>
                Combina movimentação bancária efetivada com títulos a receber líquidos e contas a
                pagar em aberto por mês de vencimento.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mês</TableHead>
                      <TableHead className="text-right">Entradas Real.</TableHead>
                      <TableHead className="text-right">Saídas Real.</TableHead>
                      <TableHead className="text-right">A Receber (Proj.)</TableHead>
                      <TableHead className="text-right">A Pagar (Proj.)</TableHead>
                      <TableHead className="text-right">Saldo do Mês</TableHead>
                      <TableHead className="text-right">Saldo Acumulado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cashFlowReport.series.map((row) => (
                      <TableRow key={row.month}>
                        <TableCell className="font-medium">
                          {formatMonthShortPt(row.month)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-success tabular-nums">
                          {formatCurrency(row.realizedInflow)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-destructive tabular-nums">
                          {formatCurrency(row.realizedOutflow)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-primary tabular-nums">
                          {formatCurrency(row.projectedInflow)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-warning tabular-nums">
                          {formatCurrency(row.projectedOutflow)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono text-sm font-semibold tabular-nums ${amountColor(row.totalNet)}`}
                        >
                          {row.totalNet >= 0 ? "+" : ""}
                          {formatCurrency(row.totalNet)}
                        </TableCell>
                        <TableCell
                          className={`text-right font-mono text-sm font-bold tabular-nums ${
                            row.cumulativeBalance < 0 ? "text-destructive" : "text-foreground"
                          }`}
                        >
                          {formatCurrency(row.cumulativeBalance)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* ABA 3: PACOTE DO CONTADOR (ZIP) */}
      {activeTab === "accountant" && accountantPreview ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <PackageCheckIcon className="size-4 text-primary" aria-hidden="true" />
                  Pacote Mensal do Contador (.zip)
                </CardTitle>
                <CardDescription>
                  Exportação completa pronta para a contabilidade: planilhas financeiras, DRE
                  (Competência e Caixa), resumo fiscal de retenções e IBS/CBS, XMLs e DANFSes.
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label htmlFor="pack-month" className="text-xs text-muted-foreground">
                    Competência
                  </Label>
                  <Input
                    id="pack-month"
                    type="month"
                    value={packMonth}
                    onChange={(e) => applyPackMonth(e.target.value)}
                    className="h-9 w-40 text-xs"
                  />
                </div>
                <Button asChild size="sm" className="h-9">
                  <a href={accountantZipHref}>
                    <DownloadIcon className="mr-1.5 size-4" aria-hidden="true" />
                    Baixar ZIP ({accountantPreview.month})
                  </a>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">NFS-es Autorizadas / Cancel.</p>
                  <p className="mt-1 font-mono text-lg font-bold text-foreground">
                    {accountantPreview.authorizedInvoicesCount} /{" "}
                    {accountantPreview.canceledInvoicesCount}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Bruto: {formatCurrency(accountantPreview.totalServicesGross)}
                  </p>
                </div>

                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">ISS &amp; Retenções NFS-e</p>
                  <p className="mt-1 font-mono text-lg font-bold text-foreground">
                    {formatCurrency(accountantPreview.totalWithheldTaxes)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    ISS total: {formatCurrency(accountantPreview.totalIss)}
                  </p>
                </div>

                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">IBS / CBS (NT 009)</p>
                  <p className="mt-1 font-mono text-lg font-bold text-primary">
                    {formatCurrency(accountantPreview.totalIbsCbs)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Detalhado no resumo fiscal CSV
                  </p>
                </div>

                <div className="rounded-lg border bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Movimento Financeiro</p>
                  <p className="mt-1 font-mono text-lg font-bold text-foreground">
                    {accountantPreview.receivablesCount} CR · {accountantPreview.payablesCount} CP
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {accountantPreview.bankTransactionsCount} lançamento(s) no extrato
                  </p>
                </div>
              </div>

              <div className="rounded-lg border p-4 text-xs">
                <p className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                  <FileSpreadsheetIcon className="size-4 text-primary" aria-hidden="true" />
                  Estrutura gerada no arquivo ZIP:
                </p>
                <ul className="grid gap-1.5 text-muted-foreground sm:grid-cols-2">
                  <li>
                    <code className="text-foreground">planilhas/contas_a_receber.csv</code>
                  </li>
                  <li>
                    <code className="text-foreground">planilhas/contas_a_pagar.csv</code>
                  </li>
                  <li>
                    <code className="text-foreground">planilhas/extrato_bancario.csv</code>
                  </li>
                  <li>
                    <code className="text-foreground">planilhas/dre_competencia.csv</code> e{" "}
                    <code className="text-foreground">dre_caixa.csv</code>
                  </li>
                  <li>
                    <code className="text-foreground">
                      planilhas/resumo_fiscal_nfse_retencoes_ibs_cbs.csv
                    </code>
                  </li>
                  <li>
                    <code className="text-foreground">nfse/autorizadas/{`{xml,pdf}`}/</code> e{" "}
                    <code className="text-foreground">nfse/canceladas/{`{xml,pdf}`}/</code>
                  </li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
