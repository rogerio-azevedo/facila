import { z } from "zod";

export const accountReceivableStatusSchema = z.enum([
  "pending",
  "partially_paid",
  "paid",
  "canceled",
]);

export const accountReceivableOriginSchema = z.enum(["batch_billing", "manual"]);

export const installmentAmountModeSchema = z.enum([
  "split_total",
  "repeat_per_installment",
]);

export const paymentMethodSchema = z.enum([
  "pix",
  "boleto",
  "transfer",
  "cash",
  "credit_card",
  "debit_card",
  "other",
]);

const optionalUuid = z
  .union([z.uuid(), z.literal("")])
  .optional()
  .transform((value) => (value === "" || !value ? undefined : value))
  .pipe(z.uuid().optional());

const optionalNotes = z
  .string()
  .max(2000)
  .trim()
  .optional()
  .or(z.literal(""))
  .transform((value) => (value === "" ? undefined : value))
  .pipe(z.string().optional());

const optionalPaymentMethod = z
  .union([paymentMethodSchema, z.literal("")])
  .optional()
  .transform((value) => (value === "" || !value ? undefined : value))
  .pipe(paymentMethodSchema.optional());

const optionalMoneyNonNeg = z
  .union([z.coerce.number().min(0), z.literal("")])
  .optional()
  .transform((value) => (value === "" || value === undefined ? 0 : value))
  .pipe(z.number().min(0));

const optionalMoneyPositive = z
  .union([z.coerce.number().positive({ error: "Valor deve ser maior que zero" }), z.literal("")])
  .optional()
  .transform((value) => (value === "" || value === undefined ? undefined : value))
  .pipe(z.number().positive().optional());

export const accountReceivableSchema = z
  .object({
    clientId: z.uuid({ error: "Cliente obrigatório" }),
    contractId: optionalUuid,
    description: z.string().min(1, { error: "Descrição obrigatória" }).max(500).trim(),
    amount: z.coerce
      .number({ error: "Valor obrigatório" })
      .positive({ error: "Valor deve ser maior que zero" }),
    competenceDate: z.coerce.date({ error: "Competência obrigatória" }),
    issueDate: z.coerce.date({ error: "Data de emissão obrigatória" }),
    dueDate: z.coerce.date({ error: "Data de vencimento obrigatória" }),
    issuerId: optionalUuid,
    issuerServiceProfileId: optionalUuid,
    bankAccountId: optionalUuid,
    categoryId: optionalUuid,
    costCenterId: optionalUuid,
    paymentMethod: optionalPaymentMethod,
    unconditionalDiscount: optionalMoneyNonNeg.default(0),
    installments: z.coerce.number().int().min(1).max(36).default(1),
    installmentAmountMode: installmentAmountModeSchema.default("split_total"),
    notes: optionalNotes,
  })
  .superRefine((data, ctx) => {
    if (data.unconditionalDiscount > data.amount) {
      ctx.addIssue({
        code: "custom",
        message: "Desconto incondicionado não pode exceder o valor do serviço",
        path: ["unconditionalDiscount"],
      });
    }
  })
  .transform((data) => ({
    ...data,
    competenceDate: new Date(
      Date.UTC(
        data.competenceDate.getUTCFullYear(),
        data.competenceDate.getUTCMonth(),
        1,
      ),
    ),
  }));

export type AccountReceivableInput = z.infer<typeof accountReceivableSchema>;

export const accountReceivableUpdateSchema = z.object({
  description: z.string().min(1, { error: "Descrição obrigatória" }).max(500).trim(),
  amount: z.coerce
    .number({ error: "Valor obrigatório" })
    .positive({ error: "Valor deve ser maior que zero" }),
  dueDate: z.coerce.date({ error: "Data de vencimento obrigatória" }),
  issuerId: optionalUuid,
  issuerServiceProfileId: optionalUuid,
  bankAccountId: optionalUuid,
  categoryId: optionalUuid,
  costCenterId: optionalUuid,
  paymentMethod: optionalPaymentMethod,
  unconditionalDiscount: optionalMoneyNonNeg.optional(),
  notes: optionalNotes,
});

export type AccountReceivableUpdateInput = z.infer<typeof accountReceivableUpdateSchema>;

export const settleAccountReceivableSchema = z.object({
  paymentDate: z.coerce.date({ error: "Data de pagamento obrigatória" }),
  paymentMethod: paymentMethodSchema,
  paidAmount: optionalMoneyPositive,
  interestAmount: optionalMoneyNonNeg.default(0),
  fineAmount: optionalMoneyNonNeg.default(0),
  discountAmount: optionalMoneyNonNeg.default(0),
  bankAccountId: optionalUuid,
  notes: optionalNotes,
});

export const markAccountReceivablePaidSchema = settleAccountReceivableSchema;

export type SettleAccountReceivableInput = z.infer<typeof settleAccountReceivableSchema>;
export type MarkAccountReceivablePaidInput = SettleAccountReceivableInput;

const listStatusSchema = z.enum([
  "pending",
  "partially_paid",
  "paid",
  "canceled",
  "overdue",
]);

export const accountReceivableListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  clientId: z.uuid().optional(),
  issuerId: z.uuid().optional(),
  status: listStatusSchema.optional(),
  origin: accountReceivableOriginSchema.optional(),
  competenceMonth: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .int()
    .catch(10)
    .transform((value) => ([10, 20, 50].includes(value) ? value : 10)),
});

export type AccountReceivableListQuery = z.infer<typeof accountReceivableListQuerySchema>;

export function parseAccountReceivableListQuery(
  searchParams: Record<string, string | string[] | undefined>,
): AccountReceivableListQuery {
  const get = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : undefined;
  };

  return accountReceivableListQuerySchema.parse({
    q: get("q"),
    clientId: get("clientId"),
    issuerId: get("issuerId"),
    status: get("status"),
    origin: get("origin"),
    competenceMonth: get("competenceMonth"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

export type AccountReceivableFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  accountReceivableId?: string;
  createdIds?: string[];
};

export const PAYMENT_METHOD_OPTIONS = [
  { label: "PIX", value: "pix" },
  { label: "Boleto", value: "boleto" },
  { label: "Transferência", value: "transfer" },
  { label: "Dinheiro", value: "cash" },
  { label: "Cartão de crédito", value: "credit_card" },
  { label: "Cartão de débito", value: "debit_card" },
  { label: "Outros", value: "other" },
] as const;

export const ACCOUNT_RECEIVABLE_STATUS_OPTIONS = [
  { label: "Pendente", value: "pending" },
  { label: "Parcialmente pago", value: "partially_paid" },
  { label: "Pago", value: "paid" },
  { label: "Vencido", value: "overdue" },
  { label: "Cancelado", value: "canceled" },
] as const;

export const ACCOUNT_RECEIVABLE_ORIGIN_OPTIONS = [
  { label: "Avulso", value: "manual" },
  { label: "Lote de contratos", value: "batch_billing" },
] as const;

export const paymentMethodLabels: Record<z.infer<typeof paymentMethodSchema>, string> = {
  pix: "PIX",
  boleto: "Boleto",
  transfer: "Transferência",
  cash: "Dinheiro",
  credit_card: "Cartão de crédito",
  debit_card: "Cartão de débito",
  other: "Outros",
};

export const accountReceivableStatusLabels: Record<
  z.infer<typeof accountReceivableStatusSchema>,
  string
> = {
  pending: "Pendente",
  partially_paid: "Parcial",
  paid: "Pago",
  canceled: "Cancelado",
};
