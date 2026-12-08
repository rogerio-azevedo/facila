import { z } from "zod";

export const billingRunStatusSchema = z.enum([
  "processing",
  "completed",
  "partial_failed",
  "failed",
]);

export const billingRunItemStatusSchema = z.enum(["generated", "skipped", "error"]);

export const billingRunSchema = z.object({
  companyId: z.uuid(),
  competenceDate: z.date(),
  status: billingRunStatusSchema,
  createdByUserId: z.string().min(1),
  eligibleCount: z.number().int().min(0),
  generatedCount: z.number().int().min(0),
  skippedCount: z.number().int().min(0),
  errorCount: z.number().int().min(0),
  totalAmount: z.string(),
  notes: z.string().max(1000).optional(),
  completedAt: z.date().optional(),
});

export type BillingRunInput = z.infer<typeof billingRunSchema>;

export const generateBatchBillingSchema = z.object({
  competenceMonth: z.string().regex(/^\d{4}-\d{2}$/, {
    error: "Competência inválida",
  }),
  contractIds: z.array(z.uuid()).optional(),
  dueDay: z.coerce.number().int().min(1).max(31).optional(),
  onlyBatchEnabledClients: z.boolean().optional(),
  notes: z
    .string()
    .max(1000)
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((v) => (v === "" ? undefined : v))
    .pipe(z.string().optional()),
});

export type GenerateBatchBillingInput = z.infer<typeof generateBatchBillingSchema>;

export type BillingRunFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  billingRunId?: string;
  generatedCount?: number;
  skippedCount?: number;
  errorCount?: number;
};

export const billingRunStatusLabels: Record<
  z.infer<typeof billingRunStatusSchema>,
  string
> = {
  processing: "Processando",
  completed: "Concluído",
  partial_failed: "Parcial com erros",
  failed: "Falhou",
};

export const billingRunItemStatusLabels: Record<
  z.infer<typeof billingRunItemStatusSchema>,
  string
> = {
  generated: "Gerado",
  skipped: "Ignorado",
  error: "Erro",
};

export type BatchBillingPreviewStatus =
  | "ready"
  | "already_exists"
  | "out_of_term"
  | "cycle_not_due"
  | "client_batch_disabled";

export const batchBillingPreviewStatusLabels: Record<BatchBillingPreviewStatus, string> = {
  ready: "Pronto",
  already_exists: "Já gerado",
  out_of_term: "Fora da vigência",
  cycle_not_due: "Fora do ciclo",
  client_batch_disabled: "Lote desabilitado",
};

export type BatchBillingWarningCode =
  | "missing_document"
  | "missing_fiscal_address"
  | "missing_billing_email"
  | "missing_issuer"
  | "missing_bank_account";

export const batchBillingWarningLabels: Record<BatchBillingWarningCode, string> = {
  missing_document: "Sem CPF/CNPJ",
  missing_fiscal_address: "Sem end. IBGE",
  missing_billing_email: "Sem e-mail",
  missing_issuer: "Sem emitente",
  missing_bank_account: "Sem conta bancária",
};
