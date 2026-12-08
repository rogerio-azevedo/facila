import { z } from "zod";

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value.toLowerCase()))
  .pipe(z.email({ error: "E-mail inválido" }).nullable());

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .nullable()
  .or(z.literal(""))
  .transform((value) => (!value ? null : value))
  .pipe(z.uuid({ error: "Categoria inválida" }).nullable());

const emailListSchema = z.preprocess(
  (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === "string") {
      return value
        .split(/[,;\n]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean);
    }
    return [];
  },
  z.array(z.email({ error: "Um dos e-mails em cópia (BCC) é inválido" })).max(10),
);

const positiveDaysListSchema = z.preprocess(
  (value) => {
    if (Array.isArray(value)) return value.map((item) => Number(item));
    if (typeof value === "string") {
      return value
        .split(/[,;\s]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map((item) => Number(item));
    }
    return [];
  },
  z
    .array(
      z
        .number()
        .int({ error: "Informe apenas dias inteiros" })
        .min(1, { error: "Dias devem ser entre 1 e 180" })
        .max(180, { error: "Dias devem ser entre 1 e 180" }),
    )
    .max(10)
    .transform((days) => [...new Set(days)].sort((a, b) => a - b)),
);

export const companyFinanceSettingsSchema = z.object({
  billingBccEmails: emailListSchema.default([]),
  billingReplyTo: optionalEmail,
  dunningEnabled: z.boolean().default(false),
  dunningDaysBefore: positiveDaysListSchema.default([3]),
  dunningDaysAfter: positiveDaysListSchema.default([3, 7, 15]),
  autoSendOnBatchBilling: z.boolean().default(false),
  defaultRevenueCategoryId: optionalUuid,
  defaultInterestCategoryId: optionalUuid,
  defaultBankFeeCategoryId: optionalUuid,
});

export type CompanyFinanceSettingsInput = z.infer<typeof companyFinanceSettingsSchema>;

export type CompanyFinanceSettingsFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
};
