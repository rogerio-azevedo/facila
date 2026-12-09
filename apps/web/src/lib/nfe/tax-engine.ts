import Decimal from "decimal.js";

import type {
  NfeItemTaxSnapshot,
  NfeTotalsSnapshot,
} from "@/server/db/schema";

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export type SalesOperationType =
  | "sale"
  | "return"
  | "comodato"
  | "warranty_shipment"
  | "demonstration";

export function isNonFinancialOperation(op: SalesOperationType): boolean {
  return (
    op === "comodato" ||
    op === "warranty_shipment" ||
    op === "demonstration" ||
    op === "return"
  );
}

/**
 * Resolve CFOP automaticamente pela operação comercial + destino (1=Interno 5xxx, 2=Interestadual 6xxx).
 */
export function resolveNfeCfop(params: {
  operationType: SalesOperationType;
  idDest: 1 | 2;
  productCfopInternal?: string | null;
  productCfopInterstate?: string | null;
  explicitCfop?: string | null;
}): string {
  const prefix = params.idDest === 2 ? "6" : "5";

  if (params.operationType === "comodato") return `${prefix}908`;
  if (params.operationType === "warranty_shipment") return `${prefix}915`;
  if (params.operationType === "demonstration") return `${prefix}912`;
  if (params.operationType === "return") return `${prefix}202`;

  if (params.idDest === 2 && params.productCfopInterstate?.length === 4) {
    return params.productCfopInterstate;
  }
  if (params.idDest === 1 && params.productCfopInternal?.length === 4) {
    return params.productCfopInternal;
  }
  if (params.explicitCfop?.length === 4) {
    return `${prefix}${params.explicitCfop.slice(1)}`;
  }

  return `${prefix}102`;
}

/**
 * Mapeia forma de pagamento do Facila para o código oficial `tPag` da NF-e 4.00.
 */
export function mapPaymentMethodToNfeTPag(
  method: string | null | undefined,
  operationType: SalesOperationType,
): string {
  if (isNonFinancialOperation(operationType)) {
    return "90"; // Sem pagamento (Remessa / Comodato / Garantia / Devolução)
  }

  switch (method) {
    case "cash":
      return "01"; // Dinheiro
    case "credit_card":
      return "03"; // Cartão de Crédito
    case "debit_card":
      return "04"; // Cartão de Débito
    case "boleto":
      return "15"; // Boleto Bancário
    case "pix":
      return "17"; // PIX Dinâmico
    case "transfer":
      return "18"; // Transferência bancária / Carteira Digital
    default:
      return "99"; // Outros
  }
}

export function buildItemInfAdProd(params: {
  serialNumbers?: string[];
  warrantyMonths?: number | null;
  extraNote?: string | null;
}): string | null {
  const parts: string[] = [];
  if (params.serialNumbers && params.serialNumbers.length > 0) {
    parts.push(`N/S: ${params.serialNumbers.join(", ")}`);
  }
  if (params.warrantyMonths && params.warrantyMonths > 0) {
    parts.push(`Garantia: ${params.warrantyMonths} meses`);
  }
  if (params.extraNote?.trim()) {
    parts.push(params.extraNote.trim());
  }
  if (parts.length === 0) return null;
  return parts.join(" | ").slice(0, 500);
}

export type TaxCalculationItemInput = {
  lineNumber: number;
  sku: string;
  gtin?: string | null;
  description: string;
  ncm: string;
  cest?: string | null;
  cfop: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  freight: number;
  insurance: number;
  other: number;
  origin: number;
  csosn?: string | null;
  pisCst?: string | null;
  cofinsCst?: string | null;
  serialNumbers: string[];
  warrantyMonths?: number | null;
};

export type TaxCalculatedItem = TaxCalculationItemInput & {
  totalPrice: number;
  infAdProd: string | null;
  taxSnapshot: NfeItemTaxSnapshot;
};

/**
 * Motor de Cálculo Tributário NF-e 4.00 — Fase 1 (Simples Nacional CRT 1 e MEI CRT 4).
 * Aritmética 100% exata em `Decimal` (zero erro de ponto flutuante).
 */
export function calculateSimplesNfeTaxes(params: {
  crt: number;
  operationType: SalesOperationType;
  defaultCsosn: string;
  defaultPisCst: string;
  defaultCofinsCst: string;
  pCredSn: number;
  items: TaxCalculationItemInput[];
}): {
  items: TaxCalculatedItem[];
  totals: NfeTotalsSnapshot;
} {
  let vProdSum = new Decimal(0);
  let vDescSum = new Decimal(0);
  let vFreteSum = new Decimal(0);
  let vSegSum = new Decimal(0);
  let vOutroSum = new Decimal(0);

  const calculatedItems: TaxCalculatedItem[] = params.items.map((item) => {
    const qty = new Decimal(item.quantity);
    const unitPrice = new Decimal(item.unitPrice);
    const vProd = qty.mul(unitPrice).toDecimalPlaces(2);
    const vDesc = new Decimal(item.discount).toDecimalPlaces(2);
    const vFrete = new Decimal(item.freight).toDecimalPlaces(2);
    const vSeg = new Decimal(item.insurance).toDecimalPlaces(2);
    const vOutro = new Decimal(item.other).toDecimalPlaces(2);

    vProdSum = vProdSum.plus(vProd);
    vDescSum = vDescSum.plus(vDesc);
    vFreteSum = vFreteSum.plus(vFrete);
    vSegSum = vSegSum.plus(vSeg);
    vOutroSum = vOutroSum.plus(vOutro);

    // Remessas em comodato/garantia/demo usam CSOSN 400 (Não tributada pelo SN)
    let csosn = isNonFinancialOperation(params.operationType)
      ? "400"
      : item.csosn || params.defaultCsosn || "102";

    // MEI (CRT 4) usa CSOSN 102/400/500 (nunca 101 com crédito)
    if (params.crt === 4 && csosn === "101") {
      csosn = "102";
    }

    const baseNet = vProd.minus(vDesc).plus(vFrete).plus(vSeg).plus(vOutro);
    const pCred = csosn === "101" ? new Decimal(params.pCredSn) : new Decimal(0);
    const vCred = csosn === "101"
      ? baseNet.mul(pCred).div(100).toDecimalPlaces(2)
      : new Decimal(0);

    const pisCst = item.pisCst || params.defaultPisCst || "49";
    const cofinsCst = item.cofinsCst || params.defaultCofinsCst || "49";

    const taxSnapshot: NfeItemTaxSnapshot = {
      crt: params.crt,
      origin: item.origin,
      csosn,
      icmsCst: null,
      pCredSn: pCred.toNumber(),
      vCredIcmsSn: vCred.toNumber(),
      vBcIcms: 0,
      pIcms: 0,
      vIcms: 0,
      pisCst,
      vPis: 0,
      cofinsCst,
      vCofins: 0,
      ipiCst: null,
      vIpi: 0,
      vTotTrib: 0,
    };

    return {
      ...item,
      csosn,
      pisCst,
      cofinsCst,
      totalPrice: vProd.toNumber(),
      infAdProd: buildItemInfAdProd({
        serialNumbers: item.serialNumbers,
        warrantyMonths: item.warrantyMonths,
      }),
      taxSnapshot,
    };
  });

  const vNF = vProdSum
    .minus(vDescSum)
    .plus(vFreteSum)
    .plus(vSegSum)
    .plus(vOutroSum)
    .toDecimalPlaces(2);

  return {
    items: calculatedItems,
    totals: {
      vProd: vProdSum.toNumber(),
      vDesc: vDescSum.toNumber(),
      vFrete: vFreteSum.toNumber(),
      vSeg: vSegSum.toNumber(),
      vOutro: vOutroSum.toNumber(),
      vIcms: 0,
      vIcmsUfDest: 0,
      vSt: 0,
      vIpi: 0,
      vPis: 0,
      vCofins: 0,
      vTotTrib: 0,
      vNF: vNF.toNumber(),
    },
  };
}
