/**
 * Prévia client-safe de retenções fiscais e valor líquido estimado para o formulário
 * de Faturamento Avulso. Espelha exatamente as regras de `calculateEmissionTaxes`
 * sem importar `open-nfse` (serverExternalPackage).
 */

const FEDERAL_WITHHOLDING_MIN_BRL = 10;

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function toRate(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  const num = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export type TaxPreviewResult = {
  vServ: number;
  unconditionalDiscount: number;
  taxBase: number;
  vRetIss: number;
  vRetIrrf: number;
  vRetCsrf: number;
  vRetInss: number;
  totalWithheld: number;
  estimatedNetAmount: number;
  notes: string[];
};

export function estimateTaxPreview(params: {
  vServ: number;
  unconditionalDiscount?: number;
  issuer: {
    opSimpNac: string;
  };
  profile: {
    issRate: string | number;
    issRetained: boolean;
    irrfRetained?: boolean;
    irrfRate?: string | number | null;
    csrfRetained?: boolean;
    pisRetainedRate?: string | number | null;
    cofinsRetainedRate?: string | number | null;
    csllRetainedRate?: string | number | null;
    inssRetained?: boolean;
    inssRate?: string | number | null;
  };
  client: {
    personType: "individual" | "organization";
    taxRegime?: string | null;
  };
}): TaxPreviewResult {
  const notes: string[] = [];
  const vServ = roundMoney(Math.max(0, params.vServ));
  const unconditionalDiscount = roundMoney(
    Math.min(vServ, Math.max(0, params.unconditionalDiscount ?? 0)),
  );
  const taxBase = roundMoney(Math.max(0, vServ - unconditionalDiscount));

  const isNonOptant = params.issuer.opSimpNac === "1";
  const isMei = params.issuer.opSimpNac === "2";
  const isClientOrg = params.client.personType === "organization";
  const isClientSimplesOrMei =
    params.client.taxRegime === "simples_nacional" || params.client.taxRegime === "mei";

  const issRate = toRate(params.profile.issRate, 0);
  const vRetIss = !isMei && params.profile.issRetained ? roundMoney((taxBase * issRate) / 100) : 0;

  let vRetIrrf = 0;
  const irrfRate = toRate(params.profile.irrfRate, 0);
  if (params.profile.irrfRetained && irrfRate > 0) {
    if (!isNonOptant) {
      notes.push("IRRF dispensado: emitente Simples Nacional / MEI.");
    } else if (!isClientOrg) {
      notes.push("IRRF dispensado: tomador pessoa física.");
    } else {
      const raw = roundMoney((taxBase * irrfRate) / 100);
      if (raw >= FEDERAL_WITHHOLDING_MIN_BRL) {
        vRetIrrf = raw;
      } else {
        notes.push(`IRRF (R$ ${raw.toFixed(2)}) dispensado abaixo de R$ 10,00.`);
      }
    }
  }

  let vRetCsrf = 0;
  if (params.profile.csrfRetained) {
    if (!isNonOptant) {
      notes.push("CSRF dispensada: emitente Simples Nacional / MEI.");
    } else if (!isClientOrg) {
      notes.push("CSRF dispensada: tomador pessoa física.");
    } else if (isClientSimplesOrMei) {
      notes.push("CSRF dispensada: tomador Simples Nacional / MEI.");
    } else {
      const pis = roundMoney((taxBase * toRate(params.profile.pisRetainedRate, 0.65)) / 100);
      const cofins = roundMoney((taxBase * toRate(params.profile.cofinsRetainedRate, 3.0)) / 100);
      const csll = roundMoney((taxBase * toRate(params.profile.csllRetainedRate, 1.0)) / 100);
      const rawTotal = roundMoney(pis + cofins + csll);
      if (rawTotal >= FEDERAL_WITHHOLDING_MIN_BRL) {
        vRetCsrf = rawTotal;
      } else {
        notes.push(`CSRF (R$ ${rawTotal.toFixed(2)}) dispensada abaixo de R$ 10,00.`);
      }
    }
  }

  let vRetInss = 0;
  const inssRate = toRate(params.profile.inssRate, 0);
  if (params.profile.inssRetained && inssRate > 0) {
    if (!isMei && isClientOrg) {
      vRetInss = roundMoney((taxBase * inssRate) / 100);
    }
  }

  const totalWithheld = roundMoney(vRetIss + vRetIrrf + vRetCsrf + vRetInss);
  const estimatedNetAmount = roundMoney(Math.max(0, taxBase - totalWithheld));

  return {
    vServ,
    unconditionalDiscount,
    taxBase,
    vRetIss,
    vRetIrrf,
    vRetCsrf,
    vRetInss,
    totalWithheld,
    estimatedNetAmount,
    notes,
  };
}
