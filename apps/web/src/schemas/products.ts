import { z } from "zod";

export const productStatusSchema = z.enum(["active", "inactive"]);

export const productStatusLabels = {
  active: "Ativo",
  inactive: "Inativo",
} as const;

export const productOriginLabels: Record<number, string> = {
  0: "0 - Nacional",
  1: "1 - Estrangeira (Importação direta)",
  2: "2 - Estrangeira (Mercado interno)",
  3: "3 - Nacional (> 40% importado)",
  4: "4 - Nacional (PPB)",
  5: "5 - Nacional (<= 40% importado)",
  6: "6 - Estrangeira (Sem similar)",
  7: "7 - Estrangeira (Mercado interno s/ similar)",
  8: "8 - Nacional (> 70% importado)",
};

const optionalNumeric = z
  .union([z.literal(""), z.null(), z.undefined(), z.coerce.number().min(0)])
  .transform((val) => (val === "" || val === null || val === undefined ? null : val));

const optionalDigits = (len: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || v.length === len, {
      message: `${label} deve conter exatamente ${len} dígitos`,
    })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable();

export const productSchema = z.object({
  sku: z.string().trim().min(1, "SKU é obrigatório").max(64),
  name: z.string().trim().min(2, "Nome é obrigatório").max(120),
  description: z.string().trim().max(2000).optional().nullable(),
  brand: z.string().trim().max(80).optional().nullable(),
  modelName: z.string().trim().max(80).optional().nullable(),
  gtin: z
    .string()
    .trim()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || [8, 12, 13, 14].includes(v.length), {
      message: "GTIN/EAN deve conter 8, 12, 13 ou 14 dígitos",
    })
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  unit: z.string().trim().min(1).max(6).default("UN"),
  unitPrice: z.coerce.number().min(0, "Preço de venda inválido"),
  costPrice: z.coerce.number().min(0, "Preço de custo inválido").default(0),
  netWeightKg: optionalNumeric,
  grossWeightKg: optionalNumeric,
  tracksSerialNumber: z.boolean().default(false),
  warrantyMonths: z.coerce.number().int().min(0).max(240).default(0),
  minStockQty: z.coerce.number().min(0).default(0),
  ncm: optionalDigits(8, "NCM"),
  cest: optionalDigits(7, "CEST"),
  origin: z.coerce.number().int().min(0).max(8).default(0),
  cfopInternal: optionalDigits(4, "CFOP interno"),
  cfopInterstate: optionalDigits(4, "CFOP interestadual"),
  csosn: z
    .string()
    .trim()
    .max(3)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  icmsCst: z
    .string()
    .trim()
    .max(2)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  icmsRate: optionalNumeric,
  icmsReductionPercent: optionalNumeric,
  ipiCst: z
    .string()
    .trim()
    .max(2)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  ipiRate: optionalNumeric,
  ipiCenq: z
    .string()
    .trim()
    .max(3)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  pisCst: z
    .string()
    .trim()
    .max(2)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  cofinsCst: z
    .string()
    .trim()
    .max(2)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  ibsCbsCst: z
    .string()
    .trim()
    .max(3)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  cClassTrib: z
    .string()
    .trim()
    .max(10)
    .transform((v) => (v === "" ? null : v))
    .optional()
    .nullable(),
  defaultCategoryId: z
    .union([z.literal(""), z.null(), z.undefined(), z.uuid()])
    .transform((v) => (v === "" || v === null || v === undefined ? null : v)),
  status: productStatusSchema.default("active"),
});

export type ProductInput = z.infer<typeof productSchema>;

export type ProductFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: boolean;
  id?: string;
};

export type ProductListQuery = {
  q: string;
  status: "all" | "active" | "inactive";
  tracksSerial: "all" | "yes" | "no";
};

export function parseProductListQuery(
  raw: Record<string, string | string[] | undefined>,
): ProductListQuery {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const status =
    raw.status === "active" || raw.status === "inactive" ? raw.status : "all";
  const tracksSerial =
    raw.tracksSerial === "yes" || raw.tracksSerial === "no" ? raw.tracksSerial : "all";
  return { q, status, tracksSerial };
}
