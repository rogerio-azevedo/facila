import { formatCurrency } from "@/lib/format-currency";
import { computeMeiAnnualLimitUsage, MEI_ANNUAL_REVENUE_LIMIT } from "@/lib/issuer-proxy";

type IssuerMeiLimitCardProps = {
  year: number;
  authorizedTotal: number;
  invoiceCount: number;
};

export function IssuerMeiLimitCard({
  year,
  authorizedTotal,
  invoiceCount,
}: IssuerMeiLimitCardProps) {
  const usage = computeMeiAnnualLimitUsage(authorizedTotal, MEI_ANNUAL_REVENUE_LIMIT);
  const clampedPercent = Math.min(usage.percent, 100);

  const barColor =
    usage.level === "exceeded"
      ? "bg-destructive"
      : usage.level === "warning"
        ? "bg-amber-500"
        : "bg-emerald-600";

  const statusText =
    usage.level === "exceeded"
      ? "Limite anual do MEI ultrapassado — avalie o desenquadramento com a contabilidade."
      : usage.level === "warning"
        ? "Atenção: faturamento acima de 80% do teto anual do MEI."
        : "Dentro do limite anual de faturamento do MEI.";

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Termômetro do Teto MEI ({year})</h3>
          <p className="text-xs text-muted-foreground">
            Considera apenas NFS-e autorizadas em produção neste ano ({invoiceCount} nota(s)).
          </p>
        </div>
        <div className="text-right text-sm tabular-nums">
          <span className="font-semibold">{formatCurrency(usage.total)}</span>{" "}
          <span className="text-muted-foreground">/ {formatCurrency(usage.limit)}</span>{" "}
          <span className="text-xs font-medium text-muted-foreground">({usage.percent}%)</span>
        </div>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${clampedPercent}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span
          className={
            usage.level === "exceeded"
              ? "font-medium text-destructive"
              : usage.level === "warning"
                ? "font-medium text-amber-700 dark:text-amber-400"
                : "text-muted-foreground"
          }
        >
          {statusText}
        </span>
        <span className="text-muted-foreground tabular-nums">
          Saldo restante: {formatCurrency(usage.remaining)}
        </span>
      </div>
    </div>
  );
}
