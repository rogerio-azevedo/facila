import { z } from "zod";

export const accountPayableStatusSchema = z.enum([
  "pending",
  "partially_paid",
  "paid",
  "canceled",
]);

export const accountPayablePaymentMethodSchema = z.enum([
  "pix",
  "boleto",
  "transfer",
  "cash",
  "credit_card",
  "debit_card",
  "other",
]);

export const accountPayableInstallmentModeSchema = z.enum([
  "split_total",
  "repeat_per_installment",
]);

const optionalUuid = z
  .union([z.uuid(), z.literal("")])
  .optional()
  .transform((value) => (value === "" || !value ? undefined : value))
  .pipe(z.uuid().optional());

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((value) => (value === "" ? undefined : value))
    .pipe(z.string().optional());

const optionalPaymentMethod = z
  .union([accountPayablePaymentMethodSchema, z.literal("")])
  .optional()
  .transform((value) => (value === "" || !value ? undefined : value))
  .pipe(accountPayablePaymentMethodSchema.optional());

const optionalMoneyNonNeg = z
  .union([z.coerce.number().min(0), z.literal("")])
  .optional()
  .transform((value) => (value === "" || value === undefined ? 0 : value))
  .pipe(z.number().min(0));

const optionalMoneyPositive = z
  .union([
    z.coerce.number().positive({ error: "Valor deve ser maior que zero" }),
    z.literal(""),
  ])
  .optional()
  .transform((value) => (value === "" || value === undefined ? undefined : value))
  .pipe(z.number().positive().optional());

export const accountPayableSchema = z
  .object({
    supplierId: optionalUuid,
    bankAccountId: optionalUuid,
    categoryId: optionalUuid,
    costCenterId: optionalUuid,
    description: z.string().min(1, { error: "Descrição obrigatória" }).max(500).trim(),
    amount: z.coerce
      .number({ error: "Valor obrigatório" })
      .positive({ error: "Valor deve ser maior que zero" }),
    competenceDate: z.coerce.date({ error: "Competência obrigatória" }),
    issueDate: z.coerce.date({ error: "Data de emissão obrigatória" }),
    dueDate: z.coerce.date({ error: "Data de vencimento obrigatória" }),
    paymentMethod: optionalPaymentMethod,
    barcode: optionalText(128),
    documentNumber: optionalText(64),
    installments: z.coerce.number().int().min(1).max(36).default(1),
    installmentAmountMode: accountPayableInstallmentModeSchema.default("repeat_per_installment"),
    notes: optionalText(2000),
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

export type AccountPayableInput = z.infer<typeof accountPayableSchema>;

export const accountPayableUpdateSchema = z
  .object({
    supplierId: optionalUuid,
    bankAccountId: optionalUuid,
    categoryId: optionalUuid,
    costCenterId: optionalUuid,
    description: z.string().min(1, { error: "Descrição obrigatória" }).max(500).trim(),
    amount: z.coerce
      .number({ error: "Valor obrigatório" })
      .positive({ error: "Valor deve ser maior que zero" }),
    competenceDate: z.coerce.date({ error: "Competência obrigatória" }),
    dueDate: z.coerce.date({ error: "Data de vencimento obrigatória" }),
    paymentMethod: optionalPaymentMethod,
    barcode: optionalText(128),
    documentNumber: optionalText(64),
    notes: optionalText(2000),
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

export type AccountPayableUpdateInput = z.infer<typeof accountPayableUpdateSchema>;

export const settleAccountPayableSchema = z.object({
  paymentDate: z.coerce.date({ error: "Data de pagamento obrigatória" }),
  paymentMethod: accountPayablePaymentMethodSchema,
  paidAmount: optionalMoneyPositive,
  interestAmount: optionalMoneyNonNeg.default(0),
  fineAmount: optionalMoneyNonNeg.default(0),
  discountAmount: optionalMoneyNonNeg.default(0),
  bankAccountId: optionalUuid,
  notes: optionalText(2000),
});

export type SettleAccountPayableInput = z.infer<typeof settleAccountPayableSchema>;

const listStatusSchema = z.enum([
  "pending",
  "partially_paid",
  "paid",
  "canceled",
  "overdue",
]);

export const accountPayableListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  supplierId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  status: listStatusSchema.optional(),
  dueMonth: z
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

export type AccountPayableListQuery = z.infer<typeof accountPayableListQuerySchema>;

export function parseAccountPayableListQuery(
  searchParams: Record<string, string | string[] | undefined>,
): AccountPayableListQuery {
  const get = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : undefined;
  };

  return accountPayableListQuerySchema.parse({
    q: get("q"),
    supplierId: get("supplierId"),
    categoryId: get("categoryId"),
    status: get("status"),
    dueMonth: get("dueMonth"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

export type AccountPayableFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  accountPayableId?: string;
  createdIds?: string[];
  uploadError?: string;
};

export const ACCOUNT_PAYABLE_STATUS_OPTIONS = [
  { label: "Pendente", value: "pending" },
  { label: "Parcialmente pago", value: "partially_paid" },
  { label: "Pago", value: "paid" },
  { label: "Vencido", value: "overdue" },
  { label: "Cancelado", value: "canceled" },
] as const;

export const accountPayableStatusLabels: Record<
  z.infer<typeof accountPayableStatusSchema>,
  string
> = {
  pending: "Pendente",
  partially_paid: "Parcial",
  paid: "Pago",
  canceled: "Cancelado",
};
