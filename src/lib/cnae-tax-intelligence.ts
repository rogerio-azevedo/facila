import {
  suggestNationalServiceCodeForCnae,
  type SimplesAnexo,
} from "@/lib/cnae-national-service-hints";
import { suggestNbsCodeForCnae } from "@/lib/cnae-nbs-hints";

export type CnaeServiceClassification = {
  isService: boolean;
  reason?: string;
};

export type CnaeTaxSuggestion = {
  cnaeCode: string;
  isService: boolean;
  nonServiceReason?: string;
  nationalServiceCode: string;
  nationalServiceDescription?: string;
  nbsCode: string;
  simplesAnexo?: SimplesAnexo;
  simplesAnexoExplanation?: string;
  suggestedIssRate: number;
  suggestedPTotTribSn?: number;
  confidence: "curated" | "keyword" | "manual";
};

const SIMPLES_ANEXO_LABELS: Record<SimplesAnexo, string> = {
  III: "Simples Nacional · Anexo III (faixa inicial 6,00%)",
  IV: "Simples Nacional · Anexo IV (faixa inicial 4,50%)",
  V: "Simples Nacional · Anexo V (faixa inicial 15,50%)",
  "III/V": "Simples Nacional · Anexo III com Fator R (faixa inicial 6,00%)",
};

/**
 * Classifica se um CNAE de 7 dígitos é tipicamente prestador de serviço (sujeito a ISS / NFS-e)
 * ou atividade de comércio/indústria/agropecuária (NF-e / NFC-e).
 */
export function classifyCnaeServiceEligibility(
  cnaeCode: string,
  description?: string,
): CnaeServiceClassification {
  const digits = cnaeCode.replace(/\D/g, "");
  if (digits.length !== 7) {
    return { isService: true };
  }

  // Se temos mapeamento explícito de serviço (ex.: 4520 oficinas, 461 representação, 331 manutenção, 5620 bufê)
  if (suggestNationalServiceCodeForCnae(digits)) {
    return { isService: true };
  }

  const division = Number(digits.slice(0, 2));

  // Seções A (01-03 Agro), B (05-09 Extrativa), C (10-32 Indústria de transformação)
  if (division >= 1 && division <= 32) {
    return {
      isService: false,
      reason: "Atividade industrial ou agropecuária (normalmente emite NF-e, não NFS-e).",
    };
  }

  // Seção G (45-47 Comércio atacadista e varejista), exceto oficinas/representação já cobertas acima
  if (division >= 45 && division <= 47) {
    return {
      isService: false,
      reason: "Atividade de comércio (emite NF-e / NFC-e de mercadorias, não NFS-e).",
    };
  }

  // Divisão 56 (Restaurantes, bares, lanchonetes) — exceto 5620 bufê já coberto acima
  if (division === 56) {
    return {
      isService: false,
      reason: "Alimentação/lanchonete (normalmente emite NFC-e de ICMS, não NFS-e).",
    };
  }

  // Verificação extra por texto caso apareça código fora do padrão
  if (description && /^com[ée]rcio\s+(varejista|atacadista)/i.test(description.trim())) {
    return {
      isService: false,
      reason: "Atividade de comércio (emite NF-e / NFC-e, não NFS-e).",
    };
  }

  return { isService: true };
}

/**
 * Calcula sugestão fiscal completa (LC 116, NBS, alíquota ISS e % Simples Nacional)
 * a partir do CNAE e do regime tributário do emissor.
 */
export function buildCnaeTaxSuggestion(params: {
  cnaeCode: string;
  cnaeDescription?: string;
  opSimpNac?: "1" | "2" | "3";
  nationalServiceDescription?: string;
  fallbackNationalServiceCode?: string;
  fallbackNationalServiceDescription?: string;
}): CnaeTaxSuggestion {
  const digits = params.cnaeCode.replace(/\D/g, "");
  const eligibility = classifyCnaeServiceEligibility(digits, params.cnaeDescription);
  const curated = suggestNationalServiceCodeForCnae(digits);
  const nbs = suggestNbsCodeForCnae(digits);

  const isSimplesMeEpp = params.opSimpNac === "3";
  const isMei = params.opSimpNac === "2";

  const nationalServiceCode =
    curated?.nationalServiceCode ?? params.fallbackNationalServiceCode ?? "";
  const nationalServiceDescription =
    params.nationalServiceDescription ??
    params.fallbackNationalServiceDescription ??
    curated?.label;

  const simplesAnexo = curated?.simplesAnexo ?? (eligibility.isService ? "III" : undefined);
  const suggestedPTotTribSn = isSimplesMeEpp
    ? (curated?.suggestedPTotTribSn ?? 6)
    : undefined;
  const suggestedIssRate = isMei
    ? 0
    : isSimplesMeEpp
      ? (curated?.suggestedIssRate ?? 2)
      : 3;

  const confidence: CnaeTaxSuggestion["confidence"] = curated
    ? "curated"
    : params.fallbackNationalServiceCode
      ? "keyword"
      : "manual";

  return {
    cnaeCode: digits,
    isService: eligibility.isService,
    nonServiceReason: eligibility.reason,
    nationalServiceCode,
    nationalServiceDescription,
    nbsCode: nbs?.nbsCode ?? "",
    simplesAnexo,
    simplesAnexoExplanation:
      isSimplesMeEpp && simplesAnexo ? SIMPLES_ANEXO_LABELS[simplesAnexo] : undefined,
    suggestedIssRate,
    suggestedPTotTribSn,
    confidence,
  };
}
