import { z } from "zod";

export const bankTransactionSourceSchema = z.enum([
  "opening_balance",
  "inter_webhook",
  "inter_sync",
  "inter_statement_api",
  "ofx_import",
  "cnab_return_import",
  "manual",
  "transfer",
]);

export const bankTransactionStatusSchema = z.enum([
  "unmatched",
  "matched",
  "ignored",
]);

export type BankTransactionSource = z.infer<typeof bankTransactionSourceSchema>;
export type BankTransactionStatus = z.infer<typeof bankTransactionStatusSchema>;

const optionalUuid = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((value) => (value === "" || value === null || !value ? undefined : value))
  .pipe(z.uuid().optional());

const nullableUuid = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((value) => (value === "" || value === null ? null : value))
  .pipe(z.uuid().nullable().optional());

const optionalText = (maxLen: number) =>
  z
    .string()
    .max(maxLen)
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((v) => (v === "" ? undefined : v))
    .pipe(z.string().optional());

export const manualBankTransactionSchema = z.object({
  bankAccountId: z.uuid({ error: "Conta bancária obrigatória" }),
  postedAt: z.coerce.date({ error: "Data obrigatória" }),
  amount: z.coerce.number({ error: "Valor obrigatório" }).refine((v) => v !== 0, {
    message: "Valor não pode ser zero",
  }),
  description: z.string().min(1, { error: "Descrição obrigatória" }).max(500).trim(),
  documentNumber: optionalText(128),
  categoryId: optionalUuid,
  costCenterId: optionalUuid,
  notes: optionalText(2000),
});

export const openingBalanceSchema = z.object({
  bankAccountId: z.uuid({ error: "Conta bancária obrigatória" }),
  postedAt: z.coerce.date({ error: "Data do saldo obrigatória" }),
  amount: z.coerce.number({ error: "Informe o saldo inicial" }),
});

export const bankTransferSchema = z
  .object({
    fromBankAccountId: z.uuid({ error: "Conta de origem obrigatória" }),
    toBankAccountId: z.uuid({ error: "Conta de destino obrigatória" }),
    postedAt: z.coerce.date({ error: "Data da transferência obrigatória" }),
    amount: z.coerce
      .number({ error: "Valor obrigatório" })
      .positive({ error: "Valor deve ser maior que zero" }),
    description: optionalText(500),
  })
  .refine((data) => data.fromBankAccountId !== data.toBankAccountId, {
    path: ["toBankAccountId"],
    message: "A conta de destino deve ser diferente da conta de origem",
  });

export const matchBankTransactionSchema = z
  .object({
    transactionId: z.uuid({ error: "Lançamento bancário inválido" }),
    kind: z.enum(["receivable", "payable", "category"]),
    accountReceivableId: optionalUuid,
    accountPayableId: optionalUuid,
    categoryId: optionalUuid,
    costCenterId: optionalUuid,
    notes: optionalText(2000),
  })
  .superRefine((data, ctx) => {
    if (data.kind === "receivable" && !data.accountReceivableId) {
      ctx.addIssue({
        code: "custom",
        path: ["accountReceivableId"],
        message: "Selecione o título a receber",
      });
    }
    if (data.kind === "payable" && !data.accountPayableId) {
      ctx.addIssue({
        code: "custom",
        path: ["accountPayableId"],
        message: "Selecione a conta a pagar",
      });
    }
    if (data.kind === "category" && !data.categoryId) {
      ctx.addIssue({
        code: "custom",
        path: ["categoryId"],
        message: "Selecione uma categoria DRE para conciliar",
      });
    }
  });

export const updateBankTransactionCategorySchema = z.object({
  transactionId: z.uuid({ error: "Lançamento bancário inválido" }),
  categoryId: nullableUuid,
  costCenterId: nullableUuid,
});

export type ManualBankTransactionInput = z.infer<typeof manualBankTransactionSchema>;
export type OpeningBalanceInput = z.infer<typeof openingBalanceSchema>;
export type BankTransferInput = z.infer<typeof bankTransferSchema>;
export type MatchBankTransactionInput = z.infer<typeof matchBankTransactionSchema>;
export type UpdateBankTransactionCategoryInput = z.infer<
  typeof updateBankTransactionCategorySchema
>;

export type BankTransactionFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  transactionId?: string;
};

export const bankTransactionSourceLabels: Record<BankTransactionSource, string> = {
  opening_balance: "Saldo inicial",
  inter_webhook: "Webhook Inter",
  inter_sync: "Sync Inter",
  inter_statement_api: "Extrato Inter",
  ofx_import: "Importação OFX",
  cnab_return_import: "Retorno CNAB",
  manual: "Manual",
  transfer: "Transferência",
};

export const bankTransactionStatusLabels: Record<BankTransactionStatus, string> = {
  unmatched: "Pendente",
  matched: "Conciliado",
  ignored: "Ignorado",
};
