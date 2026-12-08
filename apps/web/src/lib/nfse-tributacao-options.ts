export type IssuerTaxRegime = "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
export type IssuerPisCofinsRegime = "none" | "cumulativo" | "nao_cumulativo";
export type IssuerIbsCbsRegime = "regular" | "simples_inside" | "simples_outside" | "mei_exempt";
export type ClientTaxRegime =
  | "mei"
  | "simples_nacional"
  | "lucro_presumido"
  | "lucro_real"
  | "public_entity"
  | "exempt";

/**
 * Códigos de Situação Tributária oficiais do IBS/CBS (LC 214/2025 · IT 2025.002).
 * Os 3 primeiros dígitos de `cClassTrib` devem coincidir com este CST (regra E0959).
 */
export const IBS_CBS_CST_OPTIONS = [
  { value: "000", label: "000 — Tributação integral (IBS/CBS padrão)" },
  { value: "200", label: "200 — Alíquota reduzida (30% / 60%) ou alíquota zero" },
  { value: "400", label: "400 — Isenção" },
  { value: "410", label: "410 — Imunidade ou não incidência (ex.: exportação)" },
  { value: "510", label: "510 — Diferimento" },
  { value: "550", label: "550 — Suspensão" },
] as const;

/** Alias mantido por compatibilidade com componentes legados. */
export const ISSQN_CST_OPTIONS = IBS_CBS_CST_OPTIONS;

export const VALID_IBS_CBS_CSTS = new Set<string>(
  IBS_CBS_CST_OPTIONS.map((option) => option.value),
);

export const TRIB_ISSQN_OPTIONS = [
  { value: "1", label: "1 — Operação tributável pelo ISSQN" },
  { value: "2", label: "2 — Imunidade" },
  { value: "3", label: "3 — Exportação de serviço" },
  { value: "4", label: "4 — Não incidência (ex.: locação 99.XX.XX)" },
] as const;

export const ISSUER_TAX_REGIME_OPTIONS: ReadonlyArray<{
  value: IssuerTaxRegime;
  label: string;
  description: string;
}> = [
  {
    value: "simples_nacional",
    label: "Simples Nacional (ME/EPP)",
    description: "Recolhimento unificado no DAS com opção futura de IBS/CBS por dentro ou por fora.",
  },
  {
    value: "mei",
    label: "MEI (Microempreendedor Individual)",
    description: "ISS fixo no DAS; dispensa de retenções federais e destaque simplificado.",
  },
  {
    value: "lucro_presumido",
    label: "Lucro Presumido (Não optante)",
    description: "PIS 0,65% e COFINS 3% cumulativos, sujeito a retenções PJ→PJ e IBS/CBS regime regular.",
  },
  {
    value: "lucro_real",
    label: "Lucro Real (Não optante)",
    description: "PIS 1,65% e COFINS 7,6% não cumulativos, sujeito a retenções PJ→PJ e IBS/CBS regime regular.",
  },
];

export const PIS_COFINS_REGIME_OPTIONS: ReadonlyArray<{
  value: IssuerPisCofinsRegime;
  label: string;
}> = [
  { value: "none", label: "Não aplicável (Simples / MEI)" },
  { value: "cumulativo", label: "Cumulativo — Lucro Presumido (0,65% / 3,00%)" },
  { value: "nao_cumulativo", label: "Não cumulativo — Lucro Real (1,65% / 7,60%)" },
];

export const IBS_CBS_REGIME_OPTIONS: ReadonlyArray<{
  value: IssuerIbsCbsRegime;
  label: string;
  description: string;
}> = [
  {
    value: "regular",
    label: "Regime regular (não-cumulatividade plena)",
    description: "Obrigatório para Lucro Presumido e Lucro Real: débito na saída e crédito nas entradas.",
  },
  {
    value: "simples_inside",
    label: "Simples Nacional — por dentro do DAS (padrão)",
    description: "Paga IBS/CBS no DAS; transfere crédito limitado ao tomador B2B.",
  },
  {
    value: "simples_outside",
    label: "Simples Nacional — por fora / híbrido (Art. 41, § 3º LC 214)",
    description: "Apura IBS/CBS pelo regime regular e transfere crédito integral a clientes PJ.",
  },
  {
    value: "mei_exempt",
    label: "MEI — dispensa de apuração regular",
    description: "Tratamento diferenciado do Microempreendedor Individual.",
  },
];

export const CLIENT_TAX_REGIME_OPTIONS: ReadonlyArray<{
  value: ClientTaxRegime;
  label: string;
}> = [
  { value: "simples_nacional", label: "Simples Nacional (ME/EPP)" },
  { value: "mei", label: "MEI" },
  { value: "lucro_presumido", label: "Lucro Presumido (Regime Normal)" },
  { value: "lucro_real", label: "Lucro Real (Regime Normal)" },
  { value: "public_entity", label: "Órgão Público" },
  { value: "exempt", label: "Isento / Imune / Sem fins lucrativos" },
];

export const GOVERNMENT_ENTITY_TYPE_OPTIONS = [
  { value: "1", label: "1 — União" },
  { value: "2", label: "2 — Estado" },
  { value: "3", label: "3 — Distrito Federal" },
  { value: "4", label: "4 — Município" },
] as const;

export const PIS_COFINS_CST_OPTIONS = [
  { value: "00", label: "00 — Nenhum (padrão)" },
  { value: "01", label: "01 — Operação tributável com alíquota básica" },
  { value: "06", label: "06 — Operação tributável a alíquota zero" },
  { value: "07", label: "07 — Operação isenta da contribuição" },
  { value: "08", label: "08 — Operação sem incidência da contribuição" },
  { value: "09", label: "09 — Operação com suspensão da contribuição" },
  { value: "49", label: "49 — Outras operações de saída" },
] as const;

export const IND_DEST_OPTIONS = [
  { value: "0", label: "0 — Tomador é o destinatário" },
  { value: "1", label: "1 — Tomador não é o destinatário" },
] as const;

export const FIN_NFSE_OPTIONS = [
  { value: "0", label: "0 — Regular" },
  { value: "1", label: "1 — Complementar" },
  { value: "2", label: "2 — Ajuste" },
] as const;

export const IND_FINAL_OPTIONS = [
  { value: "0", label: "0 — Não (B2B / adquirente contribuinte)" },
  { value: "1", label: "1 — Consumidor final" },
] as const;

export const REG_AP_TRIB_SN_OPTIONS = [
  { value: "", label: "Selecione" },
  { value: "1", label: "1 — Federal e Municipal pelo SN" },
  { value: "2", label: "2 — Federal pelo SN, Municipal fora do SN" },
  { value: "3", label: "3 — Federal e Municipal fora do SN" },
] as const;

export const REG_ESP_TRIB_OPTIONS = [
  { value: "0", label: "0 — Sem regime especial" },
  { value: "1", label: "1 — Ato cooperado" },
  { value: "2", label: "2 — Estimativa" },
  { value: "3", label: "3 — Microempresa municipal" },
  { value: "4", label: "4 — Notário/registrador" },
  { value: "5", label: "5 — Profissional autônomo" },
  { value: "6", label: "6 — Sociedade de profissionais" },
] as const;

export function deriveOpSimpNacFromTaxRegime(taxRegime: IssuerTaxRegime): "1" | "2" | "3" {
  switch (taxRegime) {
    case "mei":
      return "2";
    case "simples_nacional":
      return "3";
    case "lucro_presumido":
    case "lucro_real":
      return "1";
  }
}

export function deriveTaxRegimeFromOpSimpNac(opSimpNac: string): IssuerTaxRegime {
  switch (opSimpNac) {
    case "2":
      return "mei";
    case "3":
      return "simples_nacional";
    default:
      return "lucro_presumido";
  }
}

export function deriveDefaultPisCofinsRegime(taxRegime: IssuerTaxRegime): IssuerPisCofinsRegime {
  switch (taxRegime) {
    case "lucro_presumido":
      return "cumulativo";
    case "lucro_real":
      return "nao_cumulativo";
    case "mei":
    case "simples_nacional":
      return "none";
  }
}

export function deriveDefaultIbsCbsRegime(taxRegime: IssuerTaxRegime): IssuerIbsCbsRegime {
  switch (taxRegime) {
    case "mei":
      return "mei_exempt";
    case "simples_nacional":
      return "simples_inside";
    case "lucro_presumido":
    case "lucro_real":
      return "regular";
  }
}

export function normalizeIbsCbsCst(
  cst: string | null | undefined,
  cClassTrib?: string | null,
): string {
  const cleanClassTrib = cClassTrib?.replace(/\D/g, "");
  if (cleanClassTrib && cleanClassTrib.length === 6) {
    const prefix = cleanClassTrib.slice(0, 3);
    if (VALID_IBS_CBS_CSTS.has(prefix)) {
      return prefix;
    }
  }

  if (cst && VALID_IBS_CBS_CSTS.has(cst)) {
    return cst;
  }

  return "000";
}
