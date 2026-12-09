import {
  AlertTriangleIcon,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BarChart3Icon,
  CalendarClockIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  LandmarkIcon,
  LayersIcon,
  PlusIcon,
  ReceiptIcon,
  ShieldAlertIcon,
  TrendingUpIcon,
  WalletIcon,
} from "lucide-react";
import Link from "next/link";
import { forbidden, redirect } from "next/navigation";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency, formatDate } from "@/lib/format-currency";
import { formatMonthShortPt, type AgingBucketKey } from "@/lib/reports-math";
import { appendReturnTo } from "@/lib/return-to";
import { getCompanyById } from "@/server/dal/companies";
import { getCurrentContext } from "@/server/dal/context";
import { can } from "@/server/policies";
import { getExecutiveDashboard } from "@/server/reports/dashboard";

const AGING_LABELS: Array<{ key: AgingBucketKey; label: string }> = [
  { key: "1-15", label: "1 a 15 dias" },
  { key: "16-30", label: "16 a 30 dias" },
  { key: "31-60", label: "31 a 60 dias" },
  { key: "60+", label: "Acima de 60 dias" },
];

const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

export default async function DashboardPage() {
  const ctx = await getCurrentContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.kind === "platform") {
    redirect("/platform/companies");
  }
  if (ctx.role === "technician") {
    redirect("/field");
  }
  if (ctx.role === "sales") {
    redirect("/crm");
  }
  if (!can(ctx, "reports:read")) {
    forbidden();
  }
  const [company, data] = await Promise.all([
    getCompanyById(ctx.companyId),
    getExecutiveDashboard(),
  ]);

  const { kpis, aging, bankAccounts, cashFlowSeries, alerts } = data;
  const maxBarValue = Math.max(
    1,
    ...cashFlowSeries.flatMap((row) => [row.inflow, row.outflow]),
  );

  const totalAlerts =
    alerts.expiringCertificates.length +
    alerts.upcomingReadjustments.length +
    (kpis.unmatchedTransactionsCount > 0 ? 1 : 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Dashboard Executivo"
        description={`Visão consolidada financeira e fiscal${company ? ` · ${company.name}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/accounts-receivable/new">
                <PlusIcon className="mr-1.5 size-4" aria-hidden="true" />
                Faturamento avulso
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/billing">
                <LayersIcon className="mr-1.5 size-4" aria-hidden="true" />
                Faturar lote
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/reports">
                <BarChart3Icon className="mr-1.5 size-4" aria-hidden="true" />
                DRE &amp; Relatórios
              </Link>
            </Button>
          </div>
        }
      />

      {ctx.isActingAs ? (
        <div className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-2.5 text-sm text-warning">
          Modo suporte ativo: você está operando como{" "}
          <strong>{company?.name ?? "empresa selecionada"}</strong>.
        </div>
      ) : null}

      {/* KPIs Executivos */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                MRR (Receita Recorrente)
              </p>
              <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {formatCurrency(kpis.mrr)}
              </p>
              <p className="text-xs text-muted-foreground">
                ARR {formatCurrency(kpis.arr)} · {kpis.activeContractsCount} contrato(s) ativo(s)
              </p>
            </div>
            <div className="rounded-lg bg-accent p-2.5 text-primary">
              <TrendingUpIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Recebido no Mês ({formatMonthShortPt(data.referenceMonth)})
              </p>
              <p className="font-mono text-2xl font-bold text-success tabular-nums">
                {formatCurrency(kpis.receivedThisMonth)}
              </p>
              <p className="text-xs text-muted-foreground">
                Liquidações confirmadas no mês atual
              </p>
            </div>
            <div className="rounded-lg bg-success-soft p-2.5 text-success">
              <ArrowDownLeftIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                A Receber (Em Aberto)
              </p>
              <p className="font-mono text-2xl font-bold text-primary tabular-nums">
                {formatCurrency(kpis.pendingReceivablesTotal)}
              </p>
              {kpis.overdueReceivablesCount > 0 ? (
                <Link
                  href="/accounts-receivable?status=overdue"
                  className="inline-block text-xs font-medium text-destructive hover:underline"
                >
                  {kpis.overdueReceivablesCount} vencido(s) ·{" "}
                  {formatCurrency(kpis.overdueReceivablesTotal)}
                </Link>
              ) : (
                <p className="text-xs text-success">
                  {kpis.pendingReceivablesCount} título(s) · sem inadimplência
                </p>
              )}
            </div>
            <div className="rounded-lg bg-accent p-2.5 text-primary">
              <ReceiptIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                A Pagar (Em Aberto)
              </p>
              <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {formatCurrency(kpis.pendingPayablesTotal)}
              </p>
              {kpis.overduePayablesCount > 0 ? (
                <Link
                  href="/accounts-payable?status=overdue"
                  className="inline-block text-xs font-medium text-destructive hover:underline"
                >
                  {kpis.overduePayablesCount} vencida(s) ·{" "}
                  {formatCurrency(kpis.overduePayablesTotal)}
                </Link>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {kpis.pendingPayablesCount} conta(s) a vencer
                </p>
              )}
            </div>
            <div className="rounded-lg bg-muted p-2.5 text-foreground">
              <ArrowUpRightIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Saldo Consolidado em Bancos
              </p>
              <p
                className={`font-mono text-2xl font-bold tabular-nums ${
                  kpis.consolidatedBalance < 0 ? "text-destructive" : "text-foreground"
                }`}
              >
                {formatCurrency(kpis.consolidatedBalance)}
              </p>
              <p className="text-xs text-muted-foreground">
                {bankAccounts.length} conta(s) bancária(s) ativa(s)
              </p>
            </div>
            <div className="rounded-lg bg-accent p-2.5 text-primary">
              <WalletIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Conciliação Bancária
              </p>
              <p className="font-mono text-2xl font-bold tabular-nums text-foreground">
                {kpis.unmatchedTransactionsCount}
              </p>
              {kpis.unmatchedTransactionsCount > 0 ? (
                <Link
                  href="/banking?tab=statement&status=unmatched"
                  className="inline-block text-xs font-medium text-warning hover:underline"
                >
                  Revisar lançamentos pendentes →
                </Link>
              ) : (
                <p className="text-xs text-success">Extratos 100% conciliados</p>
              )}
            </div>
            <div
              className={`rounded-lg p-2.5 ${
                kpis.unmatchedTransactionsCount > 0
                  ? "bg-warning-soft text-warning"
                  : "bg-success-soft text-success"
              }`}
            >
              <FileSpreadsheetIcon className="size-5" aria-hidden="true" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Gráfico Entradas × Saídas (6 meses) + Saldos por Conta */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Entradas × Saídas (Últimos 6 meses)</CardTitle>
              <CardDescription>
                Movimentação bancária realizada (excluindo saldo inicial e transferências).
              </CardDescription>
            </div>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/reports?tab=cashflow">Ver Fluxo de Caixa →</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-success" aria-hidden="true" />
                Entradas
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm bg-destructive/80" aria-hidden="true" />
                Saídas
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 sm:gap-4">
              {cashFlowSeries.map((row) => {
                const inPct = Math.round((row.inflow / maxBarValue) * 100);
                const outPct = Math.round((row.outflow / maxBarValue) * 100);
                return (
                  <div key={row.month} className="flex flex-col items-center gap-2">
                    <div className="flex h-36 w-full items-end justify-center gap-1.5 rounded-md bg-muted/30 px-1.5 pt-3 pb-1">
                      <div
                        title={`Entradas ${formatMonthShortPt(row.month)}: ${formatCurrency(row.inflow)}`}
                        className="w-full max-w-6 rounded-t bg-success transition-all"
                        style={{
                          height: `${row.inflow > 0 ? Math.max(6, inPct) : 0}%`,
                        }}
                      />
                      <div
                        title={`Saídas ${formatMonthShortPt(row.month)}: ${formatCurrency(row.outflow)}`}
                        className="w-full max-w-6 rounded-t bg-destructive/80 transition-all"
                        style={{
                          height: `${row.outflow > 0 ? Math.max(6, outPct) : 0}%`,
                        }}
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-xs font-medium text-foreground">
                        {formatMonthShortPt(row.month)}
                      </p>
                      <p
                        className={`font-mono text-[11px] tabular-nums ${
                          row.net >= 0 ? "text-success" : "text-destructive"
                        }`}
                      >
                        {row.net >= 0 ? "+" : ""}
                        {formatCurrency(row.net)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Saldos por Conta</CardTitle>
              <CardDescription>Posição contábil atual por banco/caixa.</CardDescription>
            </div>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/banking">Abrir</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {bankAccounts.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                Nenhuma conta bancária cadastrada.{" "}
                <Link href="/banking" className="font-medium text-primary hover:underline">
                  Cadastrar conta
                </Link>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {bankAccounts.map((acc) => (
                  <li
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-md border bg-muted/25 px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/banking?tab=statement&accountId=${acc.id}`}
                        className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                      >
                        {acc.name}
                      </Link>
                      <p className="text-[11px] text-muted-foreground">
                        {acc.bankCode ? `Banco ${acc.bankCode}` : "Caixa / Conta"}
                        {acc.unmatchedCount > 0 ? ` · ${acc.unmatchedCount} pend.` : ""}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                        acc.balance < 0 ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {formatCurrency(acc.balance)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Aging de Inadimplência + Alertas Proativos */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="text-base">Aging de Inadimplência</CardTitle>
              <CardDescription>
                Distribuição de títulos a receber vencidos por tempo de atraso.
              </CardDescription>
            </div>
            <Button size="sm" variant="ghost" asChild>
              <Link href="/accounts-receivable?status=overdue">Ver vencidos</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {AGING_LABELS.map(({ key, label }) => {
              const bucket = aging[key];
              const share =
                kpis.overdueReceivablesTotal > 0
                  ? Math.round((bucket.amount / kpis.overdueReceivablesTotal) * 100)
                  : 0;
              return (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      {label}{" "}
                      <span className="text-muted-foreground">
                        ({bucket.count} título{bucket.count === 1 ? "" : "s"})
                      </span>
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-foreground">
                      {formatCurrency(bucket.amount)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full ${
                        key === "60+"
                          ? "bg-destructive"
                          : key === "31-60"
                            ? "bg-warning"
                            : "bg-primary"
                      }`}
                      style={{ width: `${share}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              {totalAlerts > 0 ? (
                <AlertTriangleIcon className="size-4 text-warning" aria-hidden="true" />
              ) : (
                <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
              )}
              Alertas Proativos
            </CardTitle>
            <CardDescription>
              Certificados A1 vencendo, reajustes contratuais e pendências de tesouraria.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {totalAlerts === 0 ? (
              <div className="rounded-lg border border-success/30 bg-success-soft/60 p-4 text-xs text-success">
                Tudo em dia! Nenhum certificado digital vencendo em 60 dias, nenhum reajuste
                pendente neste ciclo e todos os extratos estão conciliados.
              </div>
            ) : (
              <ul className="space-y-2.5 text-xs">
                {alerts.expiringCertificates.map((cert) => (
                  <li
                    key={cert.issuerId}
                    className={`flex items-start justify-between gap-2 rounded-md border p-2.5 ${
                      cert.daysRemaining <= 15
                        ? "border-destructive/30 bg-destructive/10 text-destructive"
                        : "border-warning/30 bg-warning-soft text-warning"
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <ShieldAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <div>
                        <p className="font-semibold">
                          Certificado A1 — {cert.legalName}
                        </p>
                        <p className="opacity-90">
                          {cert.daysRemaining <= 0
                            ? `Vencido em ${formatDate(cert.validUntilYmd)}`
                            : `Vence em ${cert.daysRemaining} dia(s) (${formatDate(cert.validUntilYmd)})`}
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                      <Link href={`/issuers/${cert.issuerId}`}>Renovar</Link>
                    </Button>
                  </li>
                ))}

                {alerts.upcomingReadjustments.map((adj) => (
                  <li
                    key={adj.contractId}
                    className="flex items-start justify-between gap-2 rounded-md border border-primary/25 bg-accent/50 p-2.5 text-foreground"
                  >
                    <div className="flex items-start gap-2">
                      <CalendarClockIcon
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold">
                          Reajuste previsto — {adj.clientName} ({adj.contractName})
                        </p>
                        <p className="text-muted-foreground">
                          Mês {MONTH_NAMES[adj.readjustmentMonth - 1] ?? adj.readjustmentMonth}
                          {adj.readjustmentIndex ? ` · Índice ${adj.readjustmentIndex}` : ""} · Atual{" "}
                          {formatCurrency(adj.amount)}
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                      <Link href={appendReturnTo(`/contracts/${adj.contractId}`, "/dashboard")}>
                        Reajustar
                      </Link>
                    </Button>
                  </li>
                ))}

                {kpis.unmatchedTransactionsCount > 0 ? (
                  <li className="flex items-start justify-between gap-2 rounded-md border border-warning/30 bg-warning-soft/70 p-2.5 text-foreground">
                    <div className="flex items-start gap-2">
                      <LandmarkIcon
                        className="mt-0.5 size-4 shrink-0 text-warning"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold">
                          {kpis.unmatchedTransactionsCount} lançamento(s) bancário(s) aguardando
                          conciliação
                        </p>
                        <p className="text-muted-foreground">
                          Concilie entradas e saídas para manter o DRE de Caixa atualizado.
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="outline" className="h-7 text-xs" asChild>
                      <Link href="/banking?tab=statement&status=unmatched">Conciliar</Link>
                    </Button>
                  </li>
                ) : null}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
