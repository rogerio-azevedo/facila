import {
  salesOrderOperationTypeSchema,
  salesOrderStatusSchema,
  type SalesOrderOperationType,
  type SalesOrderStatus,
} from "@facila/shared";
import { z } from "zod";

export const salesOrderOperationTypeLabels: Record<SalesOrderOperationType, string> = {
  sale: "Venda de mercadoria",
  return: "Devolução",
  comodato: "Remessa em comodato",
  warranty_shipment: "Remessa em garantia",
  demonstration: "Demonstração",
};

export const salesOrderOperationDefaultNatOp: Record<SalesOrderOperationType, string> = {
  sale: "Venda de mercadoria",
  return: "Devolução de mercadoria",
  comodato: "Remessa de bem por conta de contrato de comodato",
  warranty_shipment: "Remessa para troca em garantia",
  demonstration: "Remessa para demonstração",
};

export const salesOrderStatusLabels: Record<SalesOrderStatus, string> = {
  draft: "Rascunho",
  confirmed: "Confirmado",
  invoiced: "Faturado (NF-e)",
  canceled: "Cancelado",
};

const optionalUuid = z
  .union([z.literal(""), z.null(), z.uuid()])
  .optional()
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

const optionalYmd = z
  .union([z.literal(""), z.null(), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
  .optional()
  .transform((v) => (v === "" || v === null || v === undefined ? null : v));

export const salesOrderPaymentMethodSchema = z.enum([
  "pix",
  "boleto",
  "transfer",
  "cash",
  "credit_card",
  "debit_card",
  "other",
]);

export const salesOrderPaymentMethodLabels: Record<string, string> = {
  boleto: "Boleto",
  pix: "Pix",
  credit_card: "Cartão de Crédito",
  debit_card: "Cartão de Débito",
  transfer: "Transferência",
  cash: "Dinheiro",
  other: "Outros",
};

export const salesOrderFreightModeLabels: Record<string, string> = {
  "9": "9 — Sem frete",
  "0": "0 — Por conta do emitente (CIF)",
  "1": "1 — Por conta do destinatário (FOB)",
  "2": "2 — Por conta de terceiros",
  "3": "3 — Transporte próprio do remetente",
  "4": "4 — Transporte próprio do destinatário",
};

export const salesOrderSchema = z.object({
  clientId: z.uuid("Selecione um cliente"),
  issuerId: optionalUuid,
  stockLocationId: optionalUuid,
  operationType: salesOrderOperationTypeSchema.default("sale"),
  natOp: z.string().trim().min(2).max(60).optional(),
  freightMode: z.enum(["0", "1", "2", "3", "4", "9"]).default("9"),
  carrierName: z.string().trim().max(120).optional().nullable(),
  carrierDocument: z.string().trim().max(20).optional().nullable(),
  volumesCount: z
    .union([z.literal(""), z.null(), z.coerce.number().int().min(0)])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  freightAmount: z.coerce.number().min(0).default(0),
  insuranceAmount: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  otherAmount: z.coerce.number().min(0).default(0),
  paymentMethod: salesOrderPaymentMethodSchema.default("boleto"),
  installmentsCount: z.coerce.number().int().min(1).max(48).default(1),
  firstDueDate: optionalYmd,
  bankAccountId: optionalUuid,
  categoryId: optionalUuid,
  costCenterId: optionalUuid,
  notes: z.string().trim().max(2000).optional().nullable(),
  additionalInfo: z.string().trim().max(2000).optional().nullable(),
});

export const salesOrderUpdateSchema = z.object({
  issuerId: optionalUuid,
  natOp: z.string().trim().min(2, "Informe a natureza da operação").max(60).optional(),
  freightMode: z.enum(["0", "1", "2", "3", "4", "9"]).default("9"),
  carrierName: z.string().trim().max(120).optional().nullable(),
  carrierDocument: z.string().trim().max(20).optional().nullable(),
  volumesCount: z
    .union([z.literal(""), z.null(), z.coerce.number().int().min(0)])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  paymentMethod: salesOrderPaymentMethodSchema.default("boleto"),
  installmentsCount: z.coerce.number().int().min(1).max(48).default(1),
  firstDueDate: optionalYmd,
  notes: z.string().trim().max(2000).optional().nullable(),
  additionalInfo: z.string().trim().max(2000).optional().nullable(),
});

export type SalesOrderInput = z.infer<typeof salesOrderSchema>;
export type SalesOrderUpdateInput = z.infer<typeof salesOrderUpdateSchema>;

export type SalesOrderFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
  id?: string;
};

export type SalesOrderListQuery = {
  q: string;
  status: "all" | SalesOrderStatus;
  operationType: "all" | SalesOrderOperationType;
};

export function parseSalesOrderListQuery(
  raw: Record<string, string | string[] | undefined>,
): SalesOrderListQuery {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const statusParsed = salesOrderStatusSchema.safeParse(raw.status);
  const opParsed = salesOrderOperationTypeSchema.safeParse(raw.operationType);
  return {
    q,
    status: statusParsed.success ? statusParsed.data : "all",
    operationType: opParsed.success ? opParsed.data : "all",
  };
}
