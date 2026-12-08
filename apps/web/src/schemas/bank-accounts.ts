import { z } from "zod";

import { parsePercent } from "@/lib/parse-percent";

export const bankAccountTypeSchema = z.enum(["checking", "savings", "cash", "investment"]);
export const bankAccountStatusSchema = z.enum(["active", "inactive", "archived"]);

export const bankAccountTypeLabels: Record<z.infer<typeof bankAccountTypeSchema>, string> = {
  checking: "Conta Corrente",
  savings: "Poupança",
  cash: "Caixa Interno",
  investment: "Investimento",
};

export const bankAccountStatusLabels: Record<z.infer<typeof bankAccountStatusSchema>, string> = {
  active: "Ativa",
  inactive: "Inativa",
  archived: "Arquivada",
};

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((value) => (!value ? null : value));

const optionalPercent = z.preprocess(
  (value) => {
    if (value === null || value === undefined || value === "") return null;
    return parsePercent(value);
  },
  z.number().min(0, { error: "Percentual inválido" }).max(100, { error: "Percentual inválido" }).nullable(),
);

function isValidYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const optionalYmdDate = z.preprocess(
  (value) => {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "invalid" : value.toISOString().slice(0, 10);
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed === "" ? null : trimmed;
    }
    return value;
  },
  z
    .string()
    .refine(isValidYmd, { message: "Data de corte inválida (use AAAA-MM-DD)" })
    .nullable(),
);

export const bankAccountSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Nome da conta obrigatório" })
    .max(160, { error: "Nome muito longo" }),
  accountType: bankAccountTypeSchema.default("checking"),
  bankCode: optionalText(16),
  bankName: optionalText(120),
  agency: optionalText(16),
  agencyDigit: optionalText(4),
  accountNumber: optionalText(32),
  accountDigit: optionalText(4),
  lateFeePercent: optionalPercent,
  dailyInterestPercent: optionalPercent,
  paymentInstructions: optionalText(300),
  currency: z.string().trim().length(3).default("BRL"),
  isDefault: z.boolean().default(false),
  status: z.enum(["active", "inactive"]).default("active"),
  statementSyncStartDate: optionalYmdDate,
});

export const bankAccountStatementCutoffSchema = z.object({
  statementSyncStartDate: optionalYmdDate,
});

export type BankAccountInput = z.infer<typeof bankAccountSchema>;
export type BankAccountStatementCutoffInput = z.infer<typeof bankAccountStatementCutoffSchema>;
export type BankAccountType = z.infer<typeof bankAccountTypeSchema>;
export type BankAccountStatus = z.infer<typeof bankAccountStatusSchema>;

export type BankAccountFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  bankAccountId?: string;
};
