import { z } from "zod";

export const contractStatusSchema = z.enum([
  "draft",
  "pending_signature",
  "pending_activation",
  "active",
  "inactive",
  "suspended",
  "ended",
]);
export type ContractStatus = z.infer<typeof contractStatusSchema>;
export const readjustmentIndexSchema = z.enum(["IPCA", "IGPM", "INPC", "FIXED"]);
export const billingCycleSchema = z.enum([
  "monthly",
  "quarterly",
  "semiannual",
  "annual",
  "one_time",
]);
export const contractPaymentMethodSchema = z.enum([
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
  .transform((value) => (value === "" || value === undefined ? undefined : value))
  .pipe(z.uuid().optional());

const optionalTriStateBoolean = z
  .union([z.boolean(), z.literal("inherit"), z.literal("true"), z.literal("false"), z.literal("")])
  .optional()
  .nullable()
  .transform((value) => {
    if (value === true || value === "true") return true;
    if (value === false || value === "false") return false;
    return null;
  });

export const contractSchema = z
  .object({
    clientId: z.uuid({ error: "Cliente obrigatório" }),
    name: z.string().min(1, { error: "Nome obrigatório" }).max(200).trim(),
    description: z
      .string()
      .max(2000)
      .trim()
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" ? undefined : v))
      .pipe(z.string().optional()),
    originalAmount: z.coerce
      .number({ error: "Valor original do contrato obrigatório" })
      .positive({ error: "Valor original deve ser maior que zero" }),
    startDate: z.coerce.date({ error: "Data de início obrigatória" }),
    endDate: z
      .union([z.coerce.date(), z.literal("")])
      .optional()
      .transform((v) => (v === "" || v === undefined ? undefined : v))
      .pipe(z.date().optional()),
    termMonths: z.coerce
      .number()
      .int()
      .min(1)
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" || v === undefined ? undefined : v))
      .pipe(z.number().int().min(1).optional()),
    dueDay: z.coerce
      .number()
      .int()
      .min(1, { error: "Dia de vencimento entre 1 e 31" })
      .max(31, { error: "Dia de vencimento entre 1 e 31" })
      .default(10),
    billingCycle: billingCycleSchema.default("monthly"),
    autoRenew: z.boolean().default(true),
    hasPenalty: z.boolean().default(false),
    penaltyTerms: z
      .string()
      .max(2000, { error: "Condições da multa devem ter no máximo 2.000 caracteres" })
      .trim()
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" ? undefined : v))
      .pipe(z.string().optional()),
    readjustmentIndex: readjustmentIndexSchema.optional().or(z.literal("")),
    readjustmentMonth: z.coerce
      .number()
      .int()
      .min(1)
      .max(12)
      .optional()
      .or(z.literal(""))
      .transform((v) => (v === "" || v === undefined ? undefined : v))
      .pipe(z.number().int().min(1).max(12).optional()),
    status: contractStatusSchema.default("active"),
    paymentMethod: contractPaymentMethodSchema.default("boleto"),
    autoEmitNfse: z.boolean().default(true),
    autoEmitBoleto: z.boolean().default(true),
    issuerId: optionalUuid,
    issuerServiceProfileId: optionalUuid,
    bankAccountId: optionalUuid,
    categoryId: optionalUuid,
    costCenterId: optionalUuid,
    issRetainedOverride: optionalTriStateBoolean,
    irrfRetainedOverride: optionalTriStateBoolean,
    csrfRetainedOverride: optionalTriStateBoolean,
    inssRetainedOverride: optionalTriStateBoolean,
  })
  .superRefine((data, ctx) => {
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: "custom",
        message: "Data de fim deve ser igual ou posterior à data de início",
        path: ["endDate"],
      });
    }
  })
  .transform((data) => ({
    ...data,
    penaltyTerms: data.hasPenalty ? data.penaltyTerms : undefined,
    readjustmentIndex:
      data.readjustmentIndex === "" || !data.readjustmentIndex
        ? undefined
        : data.readjustmentIndex,
  }));

export type ContractInput = z.infer<typeof contractSchema>;

export const contractPenaltyFilterSchema = z.enum(["yes", "no"]);

const allowedPageSizes = [10, 20, 50] as const;

export const contractListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  status: contractStatusSchema.optional(),
  hasPenalty: contractPenaltyFilterSchema.optional(),
  clientId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce
    .number()
    .int()
    .catch(10)
    .transform((value) =>
      allowedPageSizes.includes(value as (typeof allowedPageSizes)[number])
        ? (value as (typeof allowedPageSizes)[number])
        : 10,
    ),
});

export type ContractListQuery = z.infer<typeof contractListQuerySchema>;

export function parseContractListQuery(
  searchParams: Record<string, string | string[] | undefined>,
): ContractListQuery {
  const get = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : undefined;
  };

  return contractListQuerySchema.parse({
    q: get("q"),
    status: get("status"),
    hasPenalty: get("hasPenalty"),
    clientId: get("clientId"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

export type ContractFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
  contractId?: string;
  uploadError?: string;
};

export const READJUSTMENT_OPTIONS = [
  { label: "Nenhum", value: "" },
  { label: "IPCA", value: "IPCA" },
  { label: "IGPM", value: "IGPM" },
  { label: "INPC", value: "INPC" },
  { label: "Fixo / Manual", value: "FIXED" },
] as const;

export const READJUSTMENT_INDEX_LABELS: Record<
  z.infer<typeof readjustmentIndexSchema>,
  string
> = {
  IPCA: "IPCA",
  IGPM: "IGPM",
  INPC: "INPC",
  FIXED: "Fixo / Manual",
};

export const BILLING_CYCLE_OPTIONS = [
  { label: "Mensal", value: "monthly" },
  { label: "Trimestral", value: "quarterly" },
  { label: "Semestral", value: "semiannual" },
  { label: "Anual", value: "annual" },
  { label: "Cobrança única", value: "one_time" },
] as const;

export const BILLING_CYCLE_LABELS: Record<z.infer<typeof billingCycleSchema>, string> = {
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  annual: "Anual",
  one_time: "Única",
};

export const READJUSTMENT_MONTH_OPTIONS = [
  { label: "Nenhum", value: "" },
  { label: "Janeiro", value: "1" },
  { label: "Fevereiro", value: "2" },
  { label: "Março", value: "3" },
  { label: "Abril", value: "4" },
  { label: "Maio", value: "5" },
  { label: "Junho", value: "6" },
  { label: "Julho", value: "7" },
  { label: "Agosto", value: "8" },
  { label: "Setembro", value: "9" },
  { label: "Outubro", value: "10" },
  { label: "Novembro", value: "11" },
  { label: "Dezembro", value: "12" },
] as const;

export const CONTRACT_STATUS_OPTIONS = [
  { label: "Rascunho", value: "draft" },
  { label: "Aguardando assinatura", value: "pending_signature" },
  { label: "Em implantação", value: "pending_activation" },
  { label: "Ativo", value: "active" },
  { label: "Inativo", value: "inactive" },
  { label: "Suspenso", value: "suspended" },
  { label: "Encerrado", value: "ended" },
] as const;

export const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  draft: "Rascunho",
  pending_signature: "Aguardando assinatura",
  pending_activation: "Em implantação",
  active: "Ativo",
  inactive: "Inativo",
  suspended: "Suspenso",
  ended: "Encerrado",
};
