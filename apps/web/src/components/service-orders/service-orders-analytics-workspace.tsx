"use client";

import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  ClockIcon,
  DollarSignIcon,
  RefreshCcwIcon,
  StarIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format-currency";
import type { ServiceOrdersAnalyticsSummary } from "@/lib/service-orders-analytics";

type Props = {
  summary: ServiceOrdersAnalyticsSummary;
};

const PERIOD_OPTIONS = [
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
  { days: 180, label: "6 meses" },
  { days: 365, label: "12 meses" },
] as const;

export function ServiceOrdersAnalyticsWorkspace({ summary }: Props) {
  const deficitCount = summary.contractProfitability.filter(
    (c) => c.health === "deficit",
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="BI Operacional & Rentabilidade de Contratos"
        description="FTFR 30 dias, radar de SLA, retrabalho por técnico/equipamento e margem real dos contratos cruzando receita contra horas técnicas e peças cobertas."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border bg-card p-0.5">
              {PERIOD_OPTIONS.map((opt) => (
                <Link
                  key={opt.days}
                  href={`/service-orders/analytics?days=${opt.days}`}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    summary.periodDays === opt.days
                      ? "bg-navy text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </Link>
              ))}
            </div>
            <Button variant="outline" size="sm" asChild className="gap-1.5">
              <Link href="/service-orders">
                <ArrowLeftIcon className="h-4 w-4" />
                Voltar para OS
              </Link>
            </Button>
          </div>
        }
      />

      {/* KPIs Executivos */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <CheckCircle2Icon className="h-4 w-4 text-primary" />
              FTFR (1ª Visita — 30d)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-navy">{summary.ftfrPercent.toFixed(1)}%</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.reworkOrders} retrabalho(s) em {summary.completedOrders} concluídas
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ClockIcon className="h-4 w-4 text-primary" />
              SLA Cumprido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {summary.slaCompliancePercent.toFixed(1)}%
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              TMA {summary.avgResponseHours}h • TMS {summary.avgResolutionHours}h
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <StarIcon className="h-4 w-4 text-warning" />
              CSAT (Satisfação)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">
              {summary.avgCsat != null ? `${summary.avgCsat.toFixed(2)} / 5` : "—"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {summary.ratedCount} avaliação(ões) no Link Mágico
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <DollarSignIcon className="h-4 w-4 text-success" />
              Receita Extra de OS
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-success">
              {formatCurrency(summary.extraRevenueConverted)}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Conversão orçamentos: {summary.quoteConversionPercent.toFixed(0)}% (
              {summary.quotesApprovedCount}/{summary.quotesDecidedCount})
            </p>
          </CardContent>
        </Card>

        <Card className={deficitCount > 0 ? "border-destructive/40" : undefined}>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <AlertTriangleIcon
                className={`h-4 w-4 ${deficitCount > 0 ? "text-destructive" : "text-primary"}`}
              />
              Contratos em Alerta
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p
              className={`text-2xl font-bold ${
                deficitCount > 0 ? "text-destructive" : "text-navy"
              }`}
            >
              {deficitCount}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Margem operacional abaixo de 20%
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Rentabilidade Real por Contrato */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-navy">
            <TrendingUpIcon className="h-4 w-4 text-primary" />
            Rentabilidade Real por Contrato (Últimos {summary.periodDays} dias)
          </CardTitle>
          <CardDescription>
            Ordenado dos contratos mais críticos para os mais lucrativos — cruza receita contratual + extras faturados contra custo de horas técnicas e peças cobertas (garantia, comodato e contrato).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.contractProfitability.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum contrato ativo encontrado para calcular rentabilidade.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente / Contrato</TableHead>
                    <TableHead className="text-right">OS (Retrab.)</TableHead>
                    <TableHead className="text-right">Receita Período</TableHead>
                    <TableHead className="text-right">Extras OS</TableHead>
                    <TableHead className="text-right">Custo Técnico</TableHead>
                    <TableHead className="text-right">Peças Cobertas</TableHead>
                    <TableHead className="text-right">Margem Líquida</TableHead>
                    <TableHead>Saúde</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.contractProfitability.map((row) => (
                    <TableRow key={row.contractId}>
                      <TableCell>
                        <Link
                          href={`/contracts/${row.contractId}`}
                          className="font-semibold text-navy hover:underline"
                        >
                          {row.clientName}
                        </Link>
                        <p className="text-xs text-muted-foreground">{row.contractName}</p>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {row.ordersCount}
                        {row.reworkCount > 0 ? (
                          <span className="ml-1 font-semibold text-destructive">
                            ({row.reworkCount})
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatCurrency(row.periodRevenue)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-success">
                        {row.extraBilledRevenue > 0
                          ? `+${formatCurrency(row.extraBilledRevenue)}`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatCurrency(row.laborCost)}
                      </TableCell>
                      <TableCell className="text-right text-xs">
                        {formatCurrency(row.coveredPartsCost)}
                      </TableCell>
                      <TableCell
                        className={`text-right text-xs font-bold ${
                          row.netMargin < 0 ? "text-destructive" : "text-foreground"
                        }`}
                      >
                        {formatCurrency(row.netMargin)} ({row.marginPercent.toFixed(0)}%)
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            row.health === "deficit"
                              ? "bg-destructive/15 text-destructive"
                              : row.health === "attention"
                                ? "bg-warning-soft text-warning"
                                : "bg-success-soft text-success"
                          }`}
                        >
                          {row.health === "deficit"
                            ? "Deficitário"
                            : row.health === "attention"
                              ? "Atenção"
                              : "Saudável"}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Desempenho por Técnico + Produtos com Retrabalho */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <UsersIcon className="h-4 w-4 text-primary" />
              Performance &amp; FTFR por Técnico
            </CardTitle>
          </CardHeader>
          <CardContent>
            {summary.technicians.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma OS concluída com técnico atribuído neste período.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Técnico</TableHead>
                    <TableHead className="text-right">Concluídas</TableHead>
                    <TableHead className="text-right">FTFR</TableHead>
                    <TableHead className="text-right">TMS</TableHead>
                    <TableHead className="text-right">CSAT</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.technicians.map((tech) => (
                    <TableRow key={tech.userId}>
                      <TableCell className="font-medium text-foreground">
                        {tech.name}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {tech.completedCount}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold">
                        <span
                          className={
                            tech.ftfrPercent < 80 ? "text-destructive" : "text-success"
                          }
                        >
                          {tech.ftfrPercent.toFixed(0)}%
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground">
                        {tech.avgResolutionHours}h
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-navy">
                        {tech.avgRating != null ? `★ ${tech.avgRating.toFixed(1)}` : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <RefreshCcwIcon className="h-4 w-4 text-primary" />
              Equipamentos / Peças com Retrabalho (30d)
            </CardTitle>
            <CardDescription>
              Destaca modelos ou componentes envolvidos em reincidência técnica em menos de 30 dias.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary.reworkProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Excelente! Nenhum equipamento registrou reincidência de retrabalho neste período.
              </p>
            ) : (
              <div className="space-y-3">
                {summary.reworkProducts.map((prod) => (
                  <div key={prod.productKey} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-foreground">
                        {prod.description}
                      </span>
                      <span className="font-semibold text-destructive">
                        {prod.reworkOrdersCount} retrab. / {prod.totalOrdersCount} OS (
                        {prod.reworkRatePercent.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-destructive"
                        style={{ width: `${Math.min(100, prod.reworkRatePercent)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
