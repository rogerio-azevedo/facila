export type PreventiveFrequency =
  | "monthly"
  | "bimonthly"
  | "quarterly"
  | "semiannual"
  | "annual";

export const PREVENTIVE_FREQUENCY_LABELS: Record<PreventiveFrequency, string> = {
  monthly: "Mensal",
  bimonthly: "Bimestral",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
};

export const PREVENTIVE_FREQUENCY_MONTHS: Record<PreventiveFrequency, number> = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  semiannual: 6,
  annual: 12,
};

export function toUtcDateOnly(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function parseYmdToUtcDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
}

export function formatUtcDateToYmd(date: Date): string {
  return toUtcDateOnly(date).toISOString().slice(0, 10);
}

/**
 * Calcula a próxima data de preventiva a partir de `currentRunDate`, somando o intervalo
 * da frequência e fixando o dia do mês (1–28 para evitar overflow de fevereiro).
 */
export function computeNextPreventiveRunDate(
  currentRunDate: Date,
  frequency: PreventiveFrequency,
  dayOfMonth: number,
): Date {
  const clampedDay = Math.min(28, Math.max(1, Math.round(dayOfMonth)));
  const monthsToAdd = PREVENTIVE_FREQUENCY_MONTHS[frequency];
  return new Date(
    Date.UTC(
      currentRunDate.getUTCFullYear(),
      currentRunDate.getUTCMonth() + monthsToAdd,
      clampedDay,
    ),
  );
}

/**
 * Retorna `true` se o plano deve gerar a OS hoje, considerando `leadDays` de antecedência
 * e garantindo idempotência (nunca gera novamente se `lastRunDate >= nextRunDate`).
 */
export function isPreventivePlanDue(params: {
  active: boolean;
  nextRunDate: Date;
  lastRunDate: Date | null;
  leadDays: number;
  todayUtc?: Date;
}): boolean {
  if (!params.active) return false;
  const next = toUtcDateOnly(params.nextRunDate);
  if (params.lastRunDate && toUtcDateOnly(params.lastRunDate).getTime() >= next.getTime()) {
    return false;
  }

  const today = toUtcDateOnly(params.todayUtc ?? new Date());
  const triggerAtMs = next.getTime() - Math.max(0, params.leadDays) * 86_400_000;
  return today.getTime() >= triggerAtMs;
}
