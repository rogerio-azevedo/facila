import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeftIcon, ClockIcon, TargetIcon, TrendingUpIcon, TrophyIcon } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CRM_ORIGIN_OPTIONS } from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";
import { loadCrmAnalytics } from "@/server/crm/map-and-analytics";
import { requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

type AnalyticsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function CrmAnalyticsPage({ searchParams }: AnalyticsPageProps) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:analytics:read")) {
    redirect(ctx.role === "technician" ? "/field" : "/crm");
  }

  const params = await searchParams;
  const rawDays = Number(params.days ?? 90);
  const days = [30, 90, 180, 365].includes(rawDays) ? rawDays : 90;

  const data = await loadCrmAnalytics(ctx, { days });
  const originLabelMap = new Map<string, string>(
    CRM_ORIGIN_OPTIONS.map((o) => [o.value, o.label]),
  );

  const maxStageCount = Math.max(1, ...data.stageBreakdown.map((s) => s.count));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Indicadores Comerciais (CRM)"
        description={`Escopo: ${data.scope === "team" ? "Equipe completa" : "Sua carteira"} · Últimos ${days} dias`}
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md border bg-card p-0.5 text-xs">
              {[30, 90, 180].map((d) => (
                <Link
                  key={d}
                  href={`/crm/analytics?days=${d}`}
                  className={`rounded px-2.5 py-1 font-medium ${
                    days === d
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {d}d
                </Link>
              ))}
            </div>
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm">
                <ArrowLeftIcon className="mr-1.5 size-4" />
                Voltar ao CRM
              </Link>
            </Button>
          </div>
        }
      />

      {/* KPIs Executivos */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Forecast Ponderado (Avulso)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-primary tabular-nums">
                {formatCurrency(data.summary.weightedOneTimeForecast)}
              </p>
              <p className="text-xs text-muted-foreground">
                Pipeline bruto {formatCurrency(data.summary.grossOneTimePipeline)}
              </p>
            </div>
            <div className="rounded-lg bg-accent p-2 text-primary">
              <TrendingUpIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Forecast Ponderado (MRR)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-navy tabular-nums">
                {formatCurrency(data.summary.weightedMrrForecast)}/mês
              </p>
              <p className="text-xs text-muted-foreground">
                Bruto {formatCurrency(data.summary.grossMrrPipeline)}/mês · Ganho{" "}
                {formatCurrency(data.summary.wonMrrTotal)}/mês
              </p>
            </div>
            <div className="rounded-lg bg-sky/40 p-2 text-navy">
              <TargetIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Taxa de Conversão (Win Rate)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-success tabular-nums">
                {data.summary.winRatePercent}%
              </p>
              <p className="text-xs text-muted-foreground">
                {data.summary.wonCount} ganho(s) · {data.summary.lostCount} perdido(s)
              </p>
            </div>
            <div className="rounded-lg bg-success-soft p-2 text-success">
              <TrophyIcon className="size-5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-start justify-between p-4">
            <div>
              <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                Ciclo Médio &amp; Speed-to-Lead
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-foreground tabular-nums">
                {data.summary.avgSalesCycleDays}d
              </p>
              <p className="text-xs text-muted-foreground">
                1º contato:{" "}
                {data.summary.medianSpeedToLeadMinutes !== null
                  ? `${data.summary.medianSpeedToLeadMinutes} min (mediana)`
                  : "sem dados ainda"}
              </p>
            </div>
            <div className="rounded-lg bg-muted p-2 text-foreground">
              <ClockIcon className="size-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Ponte Real Lead-to-Cash (CRM → ERP) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            Esteira Real: Ganho → Cadastro ERP → Operação → Nota → Pago
          </CardTitle>
          <CardDescription>
            Visibilidade ponta a ponta de quanto das vendas ganhas já virou faturamento e caixa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-5">
            {[
              { label: "Vendas Ganhas", value: data.leadToCashBridge.wonTotal, tone: "text-navy" },
              {
                label: "Cliente ERP Vinculado",
                value: data.leadToCashBridge.linkedClientCount,
                sub:
                  data.leadToCashBridge.pendingRegistrationCount > 0
                    ? `${data.leadToCashBridge.pendingRegistrationCount} pendente(s)`
                    : "0 pendências",
                tone: "text-primary",
              },
              {
                label: "Com Pedido / Contrato / OS",
                value: data.leadToCashBridge.withErpDocumentCount,
                tone: "text-primary",
              },
              {
                label: "Com NF-e / NFS-e Autorizada",
                value: data.leadToCashBridge.invoicedCount,
                tone: "text-success",
              },
              {
                label: "Com Pagamento Liquidado",
                value: data.leadToCashBridge.paidCount,
                tone: "text-success",
              },
            ].map((item) => (
              <div key={item.label} className="rounded-lg border bg-muted/20 p-3 text-center">
                <p className={`font-mono text-2xl font-bold tabular-nums ${item.tone}`}>
                  {item.value}
                </p>
                <p className="mt-1 text-xs font-medium text-foreground">{item.label}</p>
                {item.sub ? (
                  <p className="text-[11px] text-muted-foreground">{item.sub}</p>
                ) : null}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Distribuição por Etapa */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Funil Aberto por Etapa</CardTitle>
            <CardDescription>Volume, probabilidade e valor ponderado atual.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {data.stageBreakdown.map((st) => {
              const pct = Math.round((st.count / maxStageCount) * 100);
              return (
                <div key={st.stageId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      {st.stageName}{" "}
                      <span className="text-muted-foreground">
                        ({st.count} · {st.probabilityPercent}%)
                      </span>
                    </span>
                    <span className="font-mono font-semibold text-primary tabular-nums">
                      {formatCurrency(st.weightedOneTime)}
                      {st.weightedMrr > 0 ? ` + ${formatCurrency(st.weightedMrr)}/m` : ""}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${st.count > 0 ? Math.max(6, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Motivos de Perda */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Motivos de Perda</CardTitle>
            <CardDescription>Onde ajustar preço, qualificação ou proposta.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.lossReasons.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Nenhuma perda registrada neste período.
              </p>
            ) : (
              data.lossReasons.map((r) => (
                <div
                  key={r.reasonName}
                  className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-foreground">{r.reasonName}</span>
                  <span className="font-mono text-muted-foreground">
                    {r.count}× · {formatCurrency(r.lostValue)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Origens / Canais */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Origens que Mais Convertem</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.origins.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sem dados no período.</p>
            ) : (
              data.origins.map((o) => (
                <div
                  key={o.origin}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {originLabelMap.get(o.origin) ?? o.origin}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {o.total} lead(s) · {o.won} ganho(s) ({o.conversionRate}%)
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-success">
                    {formatCurrency(o.wonValue)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Ranking por Responsável */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Desempenho por Responsável</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.owners.length === 0 ? (
              <p className="text-xs text-muted-foreground">Sem dados no período.</p>
            ) : (
              data.owners.map((owner) => (
                <div
                  key={owner.ownerId}
                  className="flex items-center justify-between rounded-md border px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-medium text-foreground">{owner.ownerName}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {owner.openCount} aberto(s) · {owner.wonCount} ganho(s) · {owner.lostCount}{" "}
                      perdido(s)
                    </p>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <p className="font-semibold text-foreground">
                      {formatCurrency(owner.wonOneTime)}
                    </p>
                    {owner.wonMrr > 0 ? (
                      <p className="text-[11px] text-primary">
                        +{formatCurrency(owner.wonMrr)}/mês
                      </p>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
