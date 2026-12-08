export type ReconciliationRuleCandidate = {
  id: string;
  bankAccountId: string | null;
  matchText: string;
  direction: "credit" | "debit";
  categoryId: string | null;
  costCenterId: string | null;
  supplierId: string | null;
  autoApply: boolean;
  priority: number;
};

export type OpenReceivableCandidate = {
  id: string;
  clientName: string;
  description: string;
  netAmount: number;
  remainingAmount: number;
  dueDateYmd: string;
  nossoNumero: string | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
};

export type OpenPayableCandidate = {
  id: string;
  supplierName: string | null;
  description: string;
  remainingAmount: number;
  dueDateYmd: string;
  documentNumber: string | null;
  bankAccountId: string | null;
  categoryId: string | null;
  costCenterId: string | null;
};

export type BankTransactionMatchInput = {
  bankAccountId: string;
  postedAtYmd: string;
  amount: number;
  description: string;
  documentNumber: string | null;
};

export type ReconciliationSuggestion =
  | {
      kind: "receivable";
      confidence: "high" | "medium";
      reason: string;
      targetId: string;
      label: string;
      amount: number;
      dueDateYmd: string;
      categoryId: string | null;
      costCenterId: string | null;
    }
  | {
      kind: "payable";
      confidence: "high" | "medium";
      reason: string;
      targetId: string;
      label: string;
      amount: number;
      dueDateYmd: string;
      categoryId: string | null;
      costCenterId: string | null;
    }
  | {
      kind: "rule";
      confidence: "high" | "medium";
      reason: string;
      ruleId: string;
      matchText: string;
      categoryId: string | null;
      costCenterId: string | null;
    };

export function normalizeMatchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function onlyDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

function diffDaysYmd(aYmd: string, bYmd: string): number {
  const a = Date.parse(`${aYmd}T00:00:00.000Z`);
  const b = Date.parse(`${bYmd}T00:00:00.000Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 9999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

/**
 * Encontra a primeira regra ativa aplicável ao lançamento bancário (respeitando prioridade,
 * direção crédito/débito, escopo de conta bancária e texto normalizado sem acentos).
 */
export function findMatchingReconciliationRule(params: {
  bankAccountId: string;
  amount: number;
  description: string;
  rules: ReconciliationRuleCandidate[];
}): ReconciliationRuleCandidate | null {
  const direction: "credit" | "debit" = params.amount >= 0 ? "credit" : "debit";
  const normalizedDesc = normalizeMatchText(params.description);
  if (!normalizedDesc) return null;

  for (const rule of params.rules) {
    if (rule.direction !== direction) continue;
    if (rule.bankAccountId && rule.bankAccountId !== params.bankAccountId) continue;
    const needle = normalizeMatchText(rule.matchText);
    if (!needle) continue;
    if (normalizedDesc.includes(needle)) {
      return rule;
    }
  }

  return null;
}

const AMOUNT_TOLERANCE = 0.05;

/**
 * Gera sugestão de conciliação em 1 clique para um lançamento bancário pendente:
 * 1. Crédito: Nosso Número exato em CR → Valor líquido/saldo em aberto (±R$ 0,05) → Regra ativa
 * 2. Débito: Documento em CP (com valor próximo) → Valor em aberto CP (±R$ 0,05) → Regra ativa
 */
export function suggestReconciliationForTransaction(params: {
  transaction: BankTransactionMatchInput;
  openReceivables: OpenReceivableCandidate[];
  openPayables: OpenPayableCandidate[];
  rules: ReconciliationRuleCandidate[];
}): ReconciliationSuggestion | null {
  const { transaction, openReceivables, openPayables, rules } = params;
  const absAmount = Math.abs(transaction.amount);
  if (absAmount <= 0) return null;

  if (transaction.amount > 0) {
    // 1. Match por Nosso Número no documento ou na descrição
    const txDocDigits = onlyDigits(transaction.documentNumber);
    const txDescDigits = onlyDigits(transaction.description);

    for (const ar of openReceivables) {
      const arNosso = onlyDigits(ar.nossoNumero);
      if (arNosso.length < 5) continue;
      if (
        (txDocDigits.length >= 5 && txDocDigits === arNosso) ||
        txDescDigits.includes(arNosso)
      ) {
        return {
          kind: "receivable",
          confidence: "high",
          reason: `Nosso Número ${ar.nossoNumero}`,
          targetId: ar.id,
          label: `${ar.clientName} · ${ar.description}`,
          amount: ar.remainingAmount,
          dueDateYmd: ar.dueDateYmd,
          categoryId: ar.categoryId,
          costCenterId: ar.costCenterId,
        };
      }
    }

    // 2. Match por valor líquido / saldo em aberto (± R$ 0,05)
    const arMatches = openReceivables
      .map((ar) => {
        const diffRemaining = Math.abs(ar.remainingAmount - absAmount);
        const diffNet = Math.abs(ar.netAmount - absAmount);
        const minDiff = Math.min(diffRemaining, diffNet);
        return {
          ar,
          minDiff,
          sameBank: ar.bankAccountId === transaction.bankAccountId ? 0 : 1,
          daysDiff: diffDaysYmd(transaction.postedAtYmd, ar.dueDateYmd),
        };
      })
      .filter((item) => item.minDiff <= AMOUNT_TOLERANCE)
      .sort(
        (a, b) =>
          a.sameBank - b.sameBank || a.minDiff - b.minDiff || a.daysDiff - b.daysDiff,
      );

    const bestAr = arMatches[0];
    if (bestAr) {
      const isHigh = bestAr.minDiff <= 0.01 && bestAr.daysDiff <= 7;
      return {
        kind: "receivable",
        confidence: isHigh ? "high" : "medium",
        reason:
          bestAr.minDiff <= 0.01
            ? "Valor exato (título a receber)"
            : "Valor aproximado (título a receber)",
        targetId: bestAr.ar.id,
        label: `${bestAr.ar.clientName} · ${bestAr.ar.description}`,
        amount: bestAr.ar.remainingAmount,
        dueDateYmd: bestAr.ar.dueDateYmd,
        categoryId: bestAr.ar.categoryId,
        costCenterId: bestAr.ar.costCenterId,
      };
    }
  } else {
    // Débito: 1. Match por número do documento + valor próximo
    const txDocNorm = normalizeMatchText(transaction.documentNumber ?? "");
    if (txDocNorm.length >= 4) {
      const docMatch = openPayables.find((ap) => {
        const apDoc = normalizeMatchText(ap.documentNumber ?? "");
        return (
          apDoc.length >= 4 &&
          apDoc === txDocNorm &&
          Math.abs(ap.remainingAmount - absAmount) <= 1.0
        );
      });
      if (docMatch) {
        return {
          kind: "payable",
          confidence: "high",
          reason: `Documento ${docMatch.documentNumber}`,
          targetId: docMatch.id,
          label: `${docMatch.supplierName ? `${docMatch.supplierName} · ` : ""}${docMatch.description}`,
          amount: docMatch.remainingAmount,
          dueDateYmd: docMatch.dueDateYmd,
          categoryId: docMatch.categoryId,
          costCenterId: docMatch.costCenterId,
        };
      }
    }

    // 2. Match por valor em aberto (± R$ 0,05)
    const apMatches = openPayables
      .map((ap) => ({
        ap,
        diff: Math.abs(ap.remainingAmount - absAmount),
        sameBank: ap.bankAccountId === transaction.bankAccountId ? 0 : 1,
        daysDiff: diffDaysYmd(transaction.postedAtYmd, ap.dueDateYmd),
      }))
      .filter((item) => item.diff <= AMOUNT_TOLERANCE)
      .sort((a, b) => a.sameBank - b.sameBank || a.diff - b.diff || a.daysDiff - b.daysDiff);

    const bestAp = apMatches[0];
    if (bestAp) {
      const isHigh = bestAp.diff <= 0.01 && bestAp.daysDiff <= 7;
      return {
        kind: "payable",
        confidence: isHigh ? "high" : "medium",
        reason:
          bestAp.diff <= 0.01
            ? "Valor exato (conta a pagar)"
            : "Valor aproximado (conta a pagar)",
        targetId: bestAp.ap.id,
        label: `${bestAp.ap.supplierName ? `${bestAp.ap.supplierName} · ` : ""}${bestAp.ap.description}`,
        amount: bestAp.ap.remainingAmount,
        dueDateYmd: bestAp.ap.dueDateYmd,
        categoryId: bestAp.ap.categoryId,
        costCenterId: bestAp.ap.costCenterId,
      };
    }
  }

  // 3. Fallback para regra automática cadastrada
  const rule = findMatchingReconciliationRule({
    bankAccountId: transaction.bankAccountId,
    amount: transaction.amount,
    description: transaction.description,
    rules,
  });

  if (rule) {
    return {
      kind: "rule",
      confidence: rule.autoApply ? "high" : "medium",
      reason: `Regra "${rule.matchText}"`,
      ruleId: rule.id,
      matchText: rule.matchText,
      categoryId: rule.categoryId,
      costCenterId: rule.costCenterId,
    };
  }

  return null;
}
