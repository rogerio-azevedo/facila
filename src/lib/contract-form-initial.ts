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
  amount: string;
  startDate: string;
  endDate: string;
  termMonths: string;
  dueDay: string;
  readjustmentIndex: string;
  readjustmentMonth: string;
  status: "active" | "inactive" | "suspended";
  issuerId: string;
  issuerServiceProfileId: string;
  issRetainedOverride: TriStateOverride;
  irrfRetainedOverride: TriStateOverride;
  csrfRetainedOverride: TriStateOverride;
  inssRetainedOverride: TriStateOverride;
};

export function buildContractFormInitial(contract: {
  clientId: string;
  name: string;
  description: string | null;
  amount: string;
  startDate: Date;
  endDate: Date | null;
  termMonths: number | null;
  dueDay: number;
  readjustmentIndex: "IPCA" | "IGPM" | "INPC" | null;
  readjustmentMonth: number | null;
  status: "active" | "inactive" | "suspended";
  issuerId?: string | null;
  issuerServiceProfileId?: string | null;
  issRetainedOverride?: boolean | null;
  irrfRetainedOverride?: boolean | null;
  csrfRetainedOverride?: boolean | null;
  inssRetainedOverride?: boolean | null;
}): ContractFormInitial {
  return {
    clientId: contract.clientId,
    name: contract.name,
    description: contract.description ?? "",
    amount: contract.amount,
    startDate: toDateInputValue(contract.startDate),
    endDate: toDateInputValue(contract.endDate),
    termMonths: contract.termMonths ? String(contract.termMonths) : "",
    dueDay: String(contract.dueDay),
    readjustmentIndex: contract.readjustmentIndex ?? "",
    readjustmentMonth: contract.readjustmentMonth ? String(contract.readjustmentMonth) : "",
    status: contract.status,
    issuerId: contract.issuerId ?? "",
    issuerServiceProfileId: contract.issuerServiceProfileId ?? "",
    issRetainedOverride: toTriState(contract.issRetainedOverride),
    irrfRetainedOverride: toTriState(contract.irrfRetainedOverride),
    csrfRetainedOverride: toTriState(contract.csrfRetainedOverride),
    inssRetainedOverride: toTriState(contract.inssRetainedOverride),
  };
}
