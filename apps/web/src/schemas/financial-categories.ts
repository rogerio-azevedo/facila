import { z } from "zod";

export const financialCategoryTypeSchema = z.enum(["income", "expense"]);

export const financialCategoryDreGroupSchema = z.enum([
  "gross_revenue",
  "deductions",
  "direct_cost",
  "operating_expense",
  "financial_result",
  "taxes",
  "distribution",
]);

export const financialCategorySystemRoleSchema = z.enum([
  "default_service_revenue",
  "default_interest_income",
  "default_bank_fee",
  "default_tax_expense",
]);

export const financialCategoryStatusSchema = z.enum(["active", "archived"]);

export const financialCategoryTypeLabels: Record<z.infer<typeof financialCategoryTypeSchema>, string> = {
  income: "Receita",
  expense: "Despesa",
};

export const financialCategoryDreGroupLabels: Record<
  z.infer<typeof financialCategoryDreGroupSchema>,
  string
> = {
  gross_revenue: "Receita Bruta",
  deductions: "Deduções e Impostos s/ Venda",
  direct_cost: "Custos Diretos",
  operating_expense: "Despesas Operacionais",
  financial_result: "Resultado Financeiro",
  taxes: "Impostos sobre o Lucro",
  distribution: "Distribuição de Lucros",
};

export const financialCategorySystemRoleLabels: Record<
  z.infer<typeof financialCategorySystemRoleSchema>,
  string
> = {
  default_service_revenue: "Receita padrão de serviços",
  default_interest_income: "Juros e multas recebidos",
  default_bank_fee: "Tarifas bancárias",
  default_tax_expense: "Impostos sobre faturamento",
};

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value))
  .pipe(z.uuid({ error: "Identificador inválido" }).nullable());

const optionalCode = z
  .string()
  .trim()
  .max(32, { error: "Código deve ter no máximo 32 caracteres" })
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value));

export const financialCategorySchema = z
  .object({
    parentId: optionalUuid,
    code: optionalCode,
    name: z
      .string()
      .trim()
      .min(2, { error: "Nome deve ter ao menos 2 caracteres" })
      .max(160, { error: "Nome deve ter no máximo 160 caracteres" }),
    type: financialCategoryTypeSchema,
    dreGroup: financialCategoryDreGroupSchema.optional(),
  })
  .transform((data) => ({
    ...data,
    dreGroup: data.dreGroup ?? (data.type === "income" ? "gross_revenue" : "operating_expense"),
  }));

export const financialCategoryUpdateSchema = financialCategorySchema;

export type FinancialCategoryInput = z.infer<typeof financialCategorySchema>;
export type FinancialCategoryType = z.infer<typeof financialCategoryTypeSchema>;
export type FinancialCategoryDreGroup = z.infer<typeof financialCategoryDreGroupSchema>;
export type FinancialCategorySystemRole = z.infer<typeof financialCategorySystemRoleSchema>;

export type FinancialCategoryFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  categoryId?: string;
};
