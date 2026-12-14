import type { BillingCycle } from "@/lib/billing";
import { toDateInputValue } from "@/lib/format-currency";

export type TriStateOverride = "inherit" | "true" | "false";

function toTriState(value: boolean | null | undefined): TriStateOverride {
  if (value === true) return "true";
  if (value === false) return "false";
  return "inherit";
}

export type ContractFormInitial = {
  clientId: string;
  name: string;
  description: string;
  originalAmount: string;
  amount: string;
  startDate: string;
  endDate: string;
  termMonths: string;
  dueDay: string;
  billingCycle: BillingCycle;
  autoRenew: boolean;
  hasPenalty: boolean;
  penaltyTerms: string;
  readjustmentIndex: string;
  readjustmentMonth: string;
  status: "draft" | "pending_signature" | "active" | "inactive" | "suspended" | "ended";
  paymentMethod: "pix" | "boleto" | "transfer" | "cash" | "credit_card" | "debit_card" | "other";
  autoEmitNfse: boolean;
  autoEmitBoleto: boolean;
  issuerId: string;
  issuerServiceProfileId: string;
  bankAccountId: string;
  categoryId: string;
  costCenterId: string;
  issRetainedOverride: TriStateOverride;
  irrfRetainedOverride: TriStateOverride;
  csrfRetainedOverride: TriStateOverride;
  inssRetainedOverride: TriStateOverride;
};

export function buildContractFormInitial(contract: {
  clientId: string;
  name: string;
  description: string | null;
  originalAmount: string;
  amount: string;
  startDate: Date;
  endDate: Date | null;
  termMonths: number | null;
  dueDay: number;
  billingCycle?: string | null;
  autoRenew?: boolean | null;
  hasPenalty?: boolean | null;
  penaltyTerms?: string | null;
  readjustmentIndex: "IPCA" | "IGPM" | "INPC" | "FIXED" | null;
  readjustmentMonth: number | null;
  status: "draft" | "pending_signature" | "active" | "inactive" | "suspended" | "ended";
  paymentMethod?: string | null;
  autoEmitNfse?: boolean | null;
  autoEmitBoleto?: boolean | null;
  issuerId?: string | null;
  issuerServiceProfileId?: string | null;
  bankAccountId?: string | null;
  categoryId?: string | null;
  costCenterId?: string | null;
  issRetainedOverride?: boolean | null;
  irrfRetainedOverride?: boolean | null;
  csrfRetainedOverride?: boolean | null;
  inssRetainedOverride?: boolean | null;
}): ContractFormInitial {
  return {
    clientId: contract.clientId,
    name: contract.name,
    description: contract.description ?? "",
    originalAmount: contract.originalAmount,
    amount: contract.amount,
    startDate: toDateInputValue(contract.startDate),
    endDate: toDateInputValue(contract.endDate),
    termMonths: contract.termMonths ? String(contract.termMonths) : "",
    dueDay: String(contract.dueDay),
    billingCycle: (contract.billingCycle as BillingCycle | undefined) ?? "monthly",
    autoRenew: contract.autoRenew ?? true,
    hasPenalty: contract.hasPenalty ?? false,
    penaltyTerms: contract.penaltyTerms ?? "",
    readjustmentIndex: contract.readjustmentIndex ?? "",
    readjustmentMonth: contract.readjustmentMonth ? String(contract.readjustmentMonth) : "",
    status: contract.status,
    paymentMethod:
      (contract.paymentMethod as ContractFormInitial["paymentMethod"] | undefined) ?? "boleto",
    autoEmitNfse: contract.autoEmitNfse ?? true,
    autoEmitBoleto: contract.autoEmitBoleto ?? true,
    issuerId: contract.issuerId ?? "",
    issuerServiceProfileId: contract.issuerServiceProfileId ?? "",
    bankAccountId: contract.bankAccountId ?? "",
    categoryId: contract.categoryId ?? "",
    costCenterId: contract.costCenterId ?? "",
    issRetainedOverride: toTriState(contract.issRetainedOverride),
    irrfRetainedOverride: toTriState(contract.irrfRetainedOverride),
    csrfRetainedOverride: toTriState(contract.csrfRetainedOverride),
    inssRetainedOverride: toTriState(contract.inssRetainedOverride),
  };
}
