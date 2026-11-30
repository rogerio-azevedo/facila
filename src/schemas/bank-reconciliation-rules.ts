import { z } from "zod";

export const reconciliationRuleDirectionSchema = z.enum(["credit", "debit"]);
export type ReconciliationRuleDirection = z.infer<typeof reconciliationRuleDirectionSchema>;

const optionalUuid = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((value) => (value === "" || value === null || !value ? undefined : value))
  .pipe(z.uuid().optional());

export const bankReconciliationRuleSchema = z.object({
  bankAccountId: optionalUuid,
  matchText: z
    .string()
    .trim()
    .min(2, { error: "Informe pelo menos 2 caracteres para busca na descrição" })
    .max(160, { error: "Texto de busca muito longo (máximo 160 caracteres)" }),
  direction: reconciliationRuleDirectionSchema,
  categoryId: optionalUuid,
  costCenterId: optionalUuid,
  supplierId: optionalUuid,
  autoApply: z.boolean().default(false),
  priority: z.coerce
    .number({ error: "Prioridade inválida" })
    .int()
    .min(1, { error: "Prioridade mínima é 1" })
    .max(9999, { error: "Prioridade máxima é 9999" })
    .default(100),
  isActive: z.boolean().default(true),
});

export type BankReconciliationRuleInput = z.infer<typeof bankReconciliationRuleSchema>;

export type BankReconciliationRuleFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  ruleId?: string;
};

export const reconciliationRuleDirectionLabels: Record<ReconciliationRuleDirection, string> = {
  credit: "Entrada (Crédito)",
  debit: "Saída (Débito)",
};
