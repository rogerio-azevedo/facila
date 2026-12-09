import Decimal from "decimal.js";

export const CRM_ORIGIN_OPTIONS = [
  { value: "manual", label: "Cadastro manual" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "indication", label: "Indicação" },
  { value: "instagram", label: "Instagram / Redes Sociais" },
  { value: "google", label: "Google / Busca" },
  { value: "outbound", label: "Prospecção ativa" },
  { value: "field_visit", label: "Visita em campo" },
  { value: "field_referral", label: "Indicação técnica (OS)" },
  { value: "existing_base", label: "Carteira / Recompra" },
  { value: "website", label: "Site / Formulário" },
] as const;

export type CrmOrigin = (typeof CRM_ORIGIN_OPTIONS)[number]["value"];

export const CRM_SALE_TYPE_LABELS = {
  product: "Produtos / Equipamentos",
  one_time_service: "Serviço avulso",
  recurring_service: "Recorrente (Contrato)",
  mixed: "Misto (Produto + Serviço/Recorrente)",
} as const;

export const CRM_ACTIVITY_TYPE_LABELS = {
  call: "Ligação",
  whatsapp: "WhatsApp",
  email: "E-mail",
  visit: "Visita",
  meeting: "Reunião",
  task: "Tarefa",
  note: "Nota",
} as const;

export const CRM_ACTIVITY_OUTCOME_LABELS: Record<string, string> = {
  answered: "Atendeu / Conversou",
  no_answer: "Sem resposta",
  sent: "Enviado",
  interested: "Interessado",
  proposal_requested: "Solicitou proposta",
  rescheduled: "Reagendado",
  completed: "Concluído",
};

export const CRM_PROPOSAL_STATUS_LABELS = {
  draft: "Rascunho",
  sent: "Enviada",
  viewed: "Visualizada",
  accepted: "Aprovada",
  rejected: "Ajuste / Recusada",
  expired: "Expirada",
  superseded: "Substituída",
} as const;

export type CrmDefaultStageSeed = {
  name: string;
  kind: "open" | "won" | "lost";
  position: number;
  probabilityPercent: number;
  rottingDays: number | null;
  colorToken: string;
};

export const DEFAULT_CRM_PIPELINE_STAGES: readonly CrmDefaultStageSeed[] = [
  {
    name: "Novo",
    kind: "open",
    position: 0,
    probabilityPercent: 10,
    rottingDays: 2,
    colorToken: "sky",
  },
  {
    name: "Em contato",
    kind: "open",
    position: 1,
    probabilityPercent: 25,
    rottingDays: 4,
    colorToken: "primary",
  },
  {
    name: "Qualificado",
    kind: "open",
    position: 2,
    probabilityPercent: 45,
    rottingDays: 6,
    colorToken: "primary",
  },
  {
    name: "Proposta",
    kind: "open",
    position: 3,
    probabilityPercent: 70,
    rottingDays: 7,
    colorToken: "warning",
  },
  {
    name: "Negociação",
    kind: "open",
    position: 4,
    probabilityPercent: 85,
    rottingDays: 5,
    colorToken: "warning",
  },
  {
    name: "Ganho",
    kind: "won",
    position: 5,
    probabilityPercent: 100,
    rottingDays: null,
    colorToken: "success",
  },
  {
    name: "Perdido",
    kind: "lost",
    position: 6,
    probabilityPercent: 0,
    rottingDays: null,
    colorToken: "destructive",
  },
];

export const DEFAULT_CRM_LOSS_REASONS: readonly string[] = [
  "Preço acima do orçamento",
  "Fechou com concorrente",
  "Sem orçamento no momento",
  "Sem fit técnico / escopo",
  "Sem retorno (ghosting)",
  "Projeto adiado / cancelado",
];

export type NextActionHealth = "none" | "overdue" | "today" | "upcoming";

export function classifyNextActionHealth(
  nextDueAt: Date | string | null | undefined,
  now = new Date(),
): NextActionHealth {
  if (!nextDueAt) return "none";
  const due = typeof nextDueAt === "string" ? new Date(nextDueAt) : nextDueAt;
  if (Number.isNaN(due.getTime())) return "none";

  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  if (due.getTime() < now.getTime()) {
    // Same day but already past time still counts as overdue for actionable urgency
    return "overdue";
  }

  if (due.getTime() <= endOfToday.getTime()) {
    return "today";
  }

  return "upcoming";
}

export function isDealRotting(params: {
  status: "open" | "won" | "lost";
  stageEnteredAt: Date | string;
  rottingDays: number | null | undefined;
  now?: Date;
}): { isRotting: boolean; daysInStage: number; overdueByDays: number } {
  const now = params.now ?? new Date();
  const entered =
    typeof params.stageEnteredAt === "string"
      ? new Date(params.stageEnteredAt)
      : params.stageEnteredAt;

  const diffMs = Math.max(0, now.getTime() - entered.getTime());
  const daysInStage = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (params.status !== "open" || !params.rottingDays || params.rottingDays <= 0) {
    return { isRotting: false, daysInStage, overdueByDays: 0 };
  }

  const overdueByDays = Math.max(0, daysInStage - params.rottingDays);
  return {
    isRotting: daysInStage >= params.rottingDays,
    daysInStage,
    overdueByDays,
  };
}

export type ProposalMathItemInput = {
  billingKind: "one_time" | "recurring";
  quantity: number | string;
  unitPrice: number | string;
  discount?: number | string | null;
};

export type ProposalMathResult = {
  itemTotals: string[];
  oneTimeSubtotal: string;
  mrrSubtotal: string;
  discountAmount: string;
  totalOneTimeAmount: string;
  totalMrrAmount: string;
};

export function computeProposalTotals(input: {
  items: ProposalMathItemInput[];
  globalDiscount?: number | string | null;
}): ProposalMathResult {
  let oneTimeSub = new Decimal(0);
  let mrrSub = new Decimal(0);
  const itemTotals: string[] = [];

  for (const item of input.items) {
    const qty = new Decimal(item.quantity || 0);
    const price = new Decimal(item.unitPrice || 0);
    const disc = new Decimal(item.discount || 0);
    const gross = qty.mul(price);
    const net = Decimal.max(0, gross.minus(disc)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    itemTotals.push(net.toFixed(2));
    if (item.billingKind === "recurring") {
      mrrSub = mrrSub.plus(net);
    } else {
      oneTimeSub = oneTimeSub.plus(net);
    }
  }

  const globalDisc = Decimal.max(0, new Decimal(input.globalDiscount || 0)).toDecimalPlaces(
    2,
    Decimal.ROUND_HALF_UP,
  );
  // Global discount applies to one-time first, then remainder to MRR if one-time is 0
  const appliedToOneTime = Decimal.min(oneTimeSub, globalDisc);
  const remainderDisc = globalDisc.minus(appliedToOneTime);
  const appliedToMrr = Decimal.min(mrrSub, remainderDisc);

  const totalOneTime = oneTimeSub
    .minus(appliedToOneTime)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const totalMrr = mrrSub.minus(appliedToMrr).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

  return {
    itemTotals,
    oneTimeSubtotal: oneTimeSub.toFixed(2),
    mrrSubtotal: mrrSub.toFixed(2),
    discountAmount: appliedToOneTime.plus(appliedToMrr).toFixed(2),
    totalOneTimeAmount: totalOneTime.toFixed(2),
    totalMrrAmount: totalMrr.toFixed(2),
  };
}

export function computeWeightedForecast(
  opportunities: Array<{
    status: "open" | "won" | "lost";
    estimatedOneTimeAmount: number | string | null;
    estimatedMrrAmount: number | string | null;
    probabilityPercent: number;
  }>,
): {
  grossOneTime: number;
  weightedOneTime: number;
  grossMrr: number;
  weightedMrr: number;
} {
  let grossOneTime = new Decimal(0);
  let weightedOneTime = new Decimal(0);
  let grossMrr = new Decimal(0);
  let weightedMrr = new Decimal(0);

  for (const opp of opportunities) {
    if (opp.status !== "open") continue;
    const prob = new Decimal(Math.min(100, Math.max(0, opp.probabilityPercent))).div(100);
    const oneTime = new Decimal(opp.estimatedOneTimeAmount || 0);
    const mrr = new Decimal(opp.estimatedMrrAmount || 0);

    grossOneTime = grossOneTime.plus(oneTime);
    weightedOneTime = weightedOneTime.plus(oneTime.mul(prob));
    grossMrr = grossMrr.plus(mrr);
    weightedMrr = weightedMrr.plus(mrr.mul(prob));
  }

  return {
    grossOneTime: grossOneTime.toDecimalPlaces(2).toNumber(),
    weightedOneTime: weightedOneTime.toDecimalPlaces(2).toNumber(),
    grossMrr: grossMrr.toDecimalPlaces(2).toNumber(),
    weightedMrr: weightedMrr.toDecimalPlaces(2).toNumber(),
  };
}

export function normalizeBrazilianPhoneToWhatsapp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) return null;
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits.length <= 15 ? digits : null;
}

export function interpolateWhatsappTemplate(
  template: string,
  vars: {
    contato?: string | null;
    empresaCliente?: string | null;
    vendedor?: string | null;
    empresa?: string | null;
    propostaCodigo?: string | null;
    propostaLink?: string | null;
  },
): string {
  const safe = (v: string | null | undefined, fallback: string) =>
    v && v.trim().length > 0 ? v.trim() : fallback;

  return template
    .replaceAll("{{contato}}", safe(vars.contato, "tudo bem"))
    .replaceAll("{{cliente}}", safe(vars.empresaCliente, ""))
    .replaceAll("{{vendedor}}", safe(vars.vendedor, "equipe comercial"))
    .replaceAll("{{empresa}}", safe(vars.empresa, "nossa empresa"))
    .replaceAll("{{proposta}}", safe(vars.propostaCodigo, ""))
    .replaceAll("{{link}}", safe(vars.propostaLink, ""));
}

export function buildWhatsappUrl(
  phoneRaw: string | null | undefined,
  message?: string | null,
): string | null {
  const phone = normalizeBrazilianPhoneToWhatsapp(phoneRaw);
  if (!phone) return null;
  const url = new URL(`https://wa.me/${phone}`);
  if (message && message.trim()) {
    url.searchParams.set("text", message.trim());
  }
  return url.toString();
}

export function buildGoogleMapsDirectionsUrl(params: {
  latitude?: number | null;
  longitude?: number | null;
  addressLabel?: string | null;
}): string | null {
  if (
    typeof params.latitude === "number" &&
    typeof params.longitude === "number" &&
    Number.isFinite(params.latitude) &&
    Number.isFinite(params.longitude)
  ) {
    return `https://www.google.com/maps/dir/?api=1&destination=${params.latitude},${params.longitude}`;
  }
  if (params.addressLabel && params.addressLabel.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(params.addressLabel.trim())}`;
  }
  return null;
}

export function isProposalExpired(
  validUntil: Date | string | null | undefined,
  now = new Date(),
): boolean {
  if (!validUntil) return false;
  const dt = typeof validUntil === "string" ? new Date(validUntil) : validUntil;
  if (Number.isNaN(dt.getTime())) return false;
  // Valid until end of that calendar date (UTC date column)
  const end = new Date(dt);
  end.setUTCHours(23, 59, 59, 999);
  return now.getTime() > end.getTime();
}

export function formatProposalCode(proposalNumber: number, versionNumber: number): string {
  return `PROP-${String(proposalNumber).padStart(4, "0")}-v${versionNumber}`;
}
