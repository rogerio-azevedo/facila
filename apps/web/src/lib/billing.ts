export type BillingCycle =
  | "monthly"
  | "quarterly"
  | "semiannual"
  | "annual"
  | "one_time";

export type InstallmentAmountMode = "split_total" | "repeat_per_installment";

export type AccountReceivableStatusLike =
  | "pending"
  | "partially_paid"
  | "paid"
  | "canceled";

/** Normaliza uma data para o 1º dia do mês (UTC). */
export function normalizeCompetenceDate(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

/** Converte "YYYY-MM" ou Date para competência (1º dia do mês). */
export function parseCompetenceMonth(value: string | Date): Date {
  if (value instanceof Date) {
    return normalizeCompetenceDate(value);
  }

  const [yearPart, monthPart] = value.split("-");
  const year = Number(yearPart);
  const month = Number(monthPart) - 1;

  if (!year || Number.isNaN(month) || month < 0 || month > 11) {
    throw new Error("invalid-competence-month");
  }

  return new Date(Date.UTC(year, month, 1));
}

export function formatCompetenceMonth(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/** Label legível da competência, ex.: "agosto de 2026". */
export function formatCompetenceLabel(value: string | Date): string {
  const date =
    typeof value === "string"
      ? parseCompetenceMonth(value)
      : normalizeCompetenceDate(value);

  return date.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Soma meses em UTC fazendo clamp para o último dia do mês alvo (ex: 31/01 + 1m -> 28/02). */
export function addMonthsUtc(baseDate: Date, monthsToAdd: number): Date {
  const year = baseDate.getUTCFullYear();
  const month = baseDate.getUTCMonth();
  const day = baseDate.getUTCDate();

  const targetZeroMonth = month + monthsToAdd;
  const targetYear = year + Math.floor(targetZeroMonth / 12);
  const targetMonth = ((targetZeroMonth % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDay);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay));
}

/** Calcula vencimento a partir do dia do contrato no mês da competência. */
export function buildDueDateFromContract(competenceDate: Date, dueDay: number): Date {
  const year = competenceDate.getUTCFullYear();
  const month = competenceDate.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(Math.max(Math.trunc(dueDay), 1), lastDay);

  return new Date(Date.UTC(year, month, day));
}

/** Verifica se o contrato está vigente no mês de competência (respeitando autoRenew). */
export function isContractActiveInCompetenceMonth(
  startDate: Date,
  endDate: Date | null,
  competenceDate: Date,
  autoRenew = true,
): boolean {
  const year = competenceDate.getUTCFullYear();
  const month = competenceDate.getUTCMonth();
  const monthStart = new Date(Date.UTC(year, month, 1));
  const monthEnd = new Date(Date.UTC(year, month + 1, 0));

  const contractStart = new Date(
    Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth(), startDate.getUTCDate()),
  );

  if (contractStart > monthEnd) {
    return false;
  }

  if (endDate && !autoRenew) {
    const contractEnd = new Date(
      Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()),
    );

    if (contractEnd < monthStart) {
      return false;
    }
  }

  return true;
}

/** Verifica se o ciclo de cobrança do contrato cai no mês da competência. */
export function isContractDueByCycle(
  startDate: Date,
  billingCycle: BillingCycle,
  competenceDate: Date,
): boolean {
  const startY = startDate.getUTCFullYear();
  const startM = startDate.getUTCMonth();
  const compY = competenceDate.getUTCFullYear();
  const compM = competenceDate.getUTCMonth();

  const monthsDiff = (compY - startY) * 12 + (compM - startM);

  if (monthsDiff < 0) {
    return false;
  }

  switch (billingCycle) {
    case "monthly":
      return true;
    case "one_time":
      return monthsDiff === 0;
    case "quarterly":
      return monthsDiff % 3 === 0;
    case "semiannual":
      return monthsDiff % 6 === 0;
    case "annual":
      return monthsDiff % 12 === 0;
    default:
      return true;
  }
}

export interface InstallmentItem {
  installmentNumber: number | null;
  installmentTotal: number | null;
  amount: string;
  amountNumber: number;
  competenceDate: Date;
  dueDate: Date;
  description: string;
}

/** Monta agenda de 1..36 parcelas com arredondamento exato em centavos. */
export function buildInstallmentSchedule(params: {
  totalAmount: number;
  installments: number;
  mode: InstallmentAmountMode;
  firstCompetenceDate: Date;
  firstDueDate: Date;
  baseDescription: string;
}): InstallmentItem[] {
  const count = Math.min(Math.max(Math.trunc(params.installments), 1), 36);
  const totalCents = Math.round(params.totalAmount * 100);
  const firstComp = normalizeCompetenceDate(params.firstCompetenceDate);
  const trimmedDesc = params.baseDescription.trim();

  if (count === 1) {
    const amountNumber = totalCents / 100;
    return [
      {
        installmentNumber: null,
        installmentTotal: null,
        amount: amountNumber.toFixed(2),
        amountNumber,
        competenceDate: firstComp,
        dueDate: new Date(
          Date.UTC(
            params.firstDueDate.getUTCFullYear(),
            params.firstDueDate.getUTCMonth(),
            params.firstDueDate.getUTCDate(),
          ),
        ),
        description: trimmedDesc,
      },
    ];
  }

  const baseCents =
    params.mode === "split_total" ? Math.floor(totalCents / count) : totalCents;
  const remainder = params.mode === "split_total" ? totalCents - baseCents * count : 0;

  return Array.from({ length: count }, (_, idx) => {
    const cents = baseCents + (idx < remainder ? 1 : 0);
    const amountNumber = cents / 100;
    const installmentNumber = idx + 1;

    return {
      installmentNumber,
      installmentTotal: count,
      amount: amountNumber.toFixed(2),
      amountNumber,
      competenceDate: addMonthsUtc(firstComp, idx),
      dueDate: addMonthsUtc(params.firstDueDate, idx),
      description: `${trimmedDesc} (${installmentNumber}/${count})`,
    };
  });
}

export interface SettlementInput {
  nominalAmount: number;
  previouslyPaid?: number;
  previousInterest?: number;
  previousFine?: number;
  previousDiscount?: number;
  paidNow?: number | null;
  interestAmount?: number;
  fineAmount?: number;
  discountAmount?: number;
}

export interface SettlementOutcome {
  previousPrincipalPaid: number;
  remainingNominalBefore: number;
  expectedFullPayoff: number;
  receivedNow: number;
  principalCoveredNow: number;
  totalPrincipalCovered: number;
  remainingNominalAfter: number;
  nextPaidAmount: number;
  nextInterestAmount: number;
  nextFineAmount: number;
  nextDiscountAmount: number;
  nextStatus: "paid" | "partially_paid";
}

function toCents(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100);
}

function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/** Calcula liquidação total ou parcial preservando histórico de juros, multa e desconto. */
export function computeSettlementOutcome(input: SettlementInput): SettlementOutcome {
  const nominalCents = Math.max(0, toCents(input.nominalAmount));
  const prevPaidCents = Math.max(0, toCents(input.previouslyPaid ?? 0));
  const prevInterestCents = Math.max(0, toCents(input.previousInterest ?? 0));
  const prevFineCents = Math.max(0, toCents(input.previousFine ?? 0));
  const prevDiscountCents = Math.max(0, toCents(input.previousDiscount ?? 0));

  const interestNowCents = Math.max(0, toCents(input.interestAmount ?? 0));
  const fineNowCents = Math.max(0, toCents(input.fineAmount ?? 0));
  const discountNowCents = Math.max(0, toCents(input.discountAmount ?? 0));

  const prevPrincipalCents = Math.max(
    0,
    prevPaidCents - prevInterestCents - prevFineCents + prevDiscountCents,
  );
  const remainingBeforeCents = Math.max(0, nominalCents - prevPrincipalCents);
  const accessoriesNowCents = interestNowCents + fineNowCents;
  const expectedPayoffCents = Math.max(
    0,
    remainingBeforeCents + accessoriesNowCents - discountNowCents,
  );

  const receivedNowCents =
    input.paidNow === undefined || input.paidNow === null
      ? expectedPayoffCents
      : Math.max(0, toCents(input.paidNow));

  const principalCoveredNowCents = Math.max(
    0,
    receivedNowCents - accessoriesNowCents + discountNowCents,
  );
  const totalPrincipalCents = prevPrincipalCents + principalCoveredNowCents;
  const isFullyPaid = totalPrincipalCents >= nominalCents;
  const remainingAfterCents = Math.max(0, nominalCents - totalPrincipalCents);

  return {
    previousPrincipalPaid: fromCents(prevPrincipalCents),
    remainingNominalBefore: fromCents(remainingBeforeCents),
    expectedFullPayoff: fromCents(expectedPayoffCents),
    receivedNow: fromCents(receivedNowCents),
    principalCoveredNow: fromCents(principalCoveredNowCents),
    totalPrincipalCovered: fromCents(totalPrincipalCents),
    remainingNominalAfter: fromCents(remainingAfterCents),
    nextPaidAmount: fromCents(prevPaidCents + receivedNowCents),
    nextInterestAmount: fromCents(prevInterestCents + interestNowCents),
    nextFineAmount: fromCents(prevFineCents + fineNowCents),
    nextDiscountAmount: fromCents(prevDiscountCents + discountNowCents),
    nextStatus: isFullyPaid ? "paid" : "partially_paid",
  };
}

/** Calcula novo valor e percentual aplicado em um reajuste de contrato. */
export function calculateContractReadjustment(params: {
  previousAmount: number;
  percentApplied?: number | null;
  newAmount?: number | null;
}): {
  previousAmount: number;
  newAmount: number;
  percentApplied: number;
} {
  const prevCents = toCents(params.previousAmount);
  if (prevCents <= 0) {
    throw new Error("previous-amount-must-be-positive");
  }

  if (params.newAmount !== undefined && params.newAmount !== null) {
    const nextCents = toCents(params.newAmount);
    if (nextCents <= 0) {
      throw new Error("new-amount-must-be-positive");
    }
    const percent = ((nextCents - prevCents) / prevCents) * 100;
    return {
      previousAmount: fromCents(prevCents),
      newAmount: fromCents(nextCents),
      percentApplied: Number(percent.toFixed(4)),
    };
  }

  if (params.percentApplied !== undefined && params.percentApplied !== null) {
    const nextCents = Math.round(prevCents * (1 + params.percentApplied / 100));
    if (nextCents <= 0) {
      throw new Error("new-amount-must-be-positive");
    }
    return {
      previousAmount: fromCents(prevCents),
      newAmount: fromCents(nextCents),
      percentApplied: Number(params.percentApplied.toFixed(4)),
    };
  }

  throw new Error("readjustment-value-required");
}

/** Calcula variação acumulada entre o valor original e o valor reajustado atual. */
export function calculateAccumulatedReadjustment(params: {
  originalAmount: number;
  currentAmount: number;
}): {
  originalAmount: number;
  currentAmount: number;
  differenceAmount: number;
  percentAccumulated: number;
} {
  const origCents = toCents(params.originalAmount);
  const currCents = toCents(params.currentAmount);
  const diffCents = currCents - origCents;
  const percent = origCents > 0 ? (diffCents / origCents) * 100 : 0;

  return {
    originalAmount: fromCents(origCents),
    currentAmount: fromCents(currCents),
    differenceAmount: fromCents(diffCents),
    percentAccumulated: Number(percent.toFixed(2)),
  };
}

/** Compara duas datas civis em UTC (-1 se a < b, 0 se iguais, 1 se a > b). */
export function compareCalendarDatesUtc(a: Date, b: Date): number {
  const aUtc = Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate());
  const bUtc = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate());
  if (aUtc < bUtc) return -1;
  if (aUtc > bUtc) return 1;
  return 0;
}

/**
 * Sugere a próxima data anual de reajuste a partir de uma data-base (último reajuste ou início),
 * alinhando ao mês de reajuste configurado no contrato quando informado.
 */
export function suggestNextReadjustmentDate(params: {
  baseDate: Date;
  readjustmentMonth?: number | null;
}): Date {
  const { baseDate, readjustmentMonth } = params;
  const baseMonth = baseDate.getUTCMonth() + 1;

  if (
    readjustmentMonth !== undefined &&
    readjustmentMonth !== null &&
    Number.isInteger(readjustmentMonth) &&
    readjustmentMonth >= 1 &&
    readjustmentMonth <= 12 &&
    readjustmentMonth !== baseMonth
  ) {
    return new Date(Date.UTC(baseDate.getUTCFullYear() + 1, readjustmentMonth - 1, 1));
  }

  return addMonthsUtc(baseDate, 12);
}

/** Título derivado: em aberto (pending ou partially_paid) com vencimento passado. */
export function isOverdue(
  status: AccountReceivableStatusLike,
  dueDate: Date,
  referenceDate = new Date(),
): boolean {
  if (status !== "pending" && status !== "partially_paid") {
    return false;
  }

  const due = new Date(
    Date.UTC(dueDate.getUTCFullYear(), dueDate.getUTCMonth(), dueDate.getUTCDate()),
  );
  const today = new Date(
    Date.UTC(
      referenceDate.getUTCFullYear(),
      referenceDate.getUTCMonth(),
      referenceDate.getUTCDate(),
    ),
  );

  return due < today;
}

export function startOfTodayUtc(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
