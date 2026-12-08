import { z } from "zod";

import { normalizeMunicipalTaxCode } from "@/lib/normalize-municipal-tax-code";
import { normalizeIbsCbsCst } from "@/lib/nfse-tributacao-options";
import { parsePercent } from "@/lib/parse-percent";

const optionalText = z
  .string()
  .trim()
  .optional()
  .or(z.literal(""))
  .transform((value) => (value === "" ? undefined : value));

const optionalPercent = z.preprocess(
  (value) => parsePercent(value),
  z.number().min(0).max(100).optional(),
);

const optionalDigits = (pattern: RegExp, message: string) =>
  z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((value) => {
      if (!value) return undefined;
      const digits = value.replace(/\D/g, "");
      return digits === "" ? undefined : digits;
    })
    .refine((value) => value === undefined || pattern.test(value), { message });

export const issuerServiceProfileSchema = z
  .object({
    name: z.string().min(1, { error: "Nome obrigatório" }).max(120).trim(),
    description: z.string().max(500).trim().optional().or(z.literal("")),
    defaultDescription: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .transform((v) => (!v ? undefined : v))
      .pipe(z.string().max(1000).optional()),
    defaultCategoryId: z
      .string()
      .trim()
      .optional()
      .or(z.literal(""))
      .transform((v) => (!v ? undefined : v))
      .pipe(z.uuid({ error: "Categoria inválida" }).optional()),
    cnaeCode: z
      .string()
      .min(1, { error: "CNAE obrigatório" })
      .transform((v) => v.replace(/\D/g, ""))
      .refine((v) => v.length === 7, { message: "CNAE inválido" }),
    nationalServiceCode: z.string().min(1, { error: "Código de tributação obrigatório" }),
    issRate: z.coerce
      .number()
      .min(0, { error: "Alíquota ISS inválida" })
      .max(100, { error: "Alíquota ISS inválida" }),
    issRetained: z.boolean().default(false),
    tribIssqn: z.enum(["1", "2", "3", "4"]).default("1"),
    issqnCst: z
      .string()
      .trim()
      .regex(/^\d{3}$/, { message: "CST inválido" })
      .default("000"),
    ibsCbsCst: z
      .string()
      .trim()
      .regex(/^\d{3}$/, { message: "CST IBS/CBS inválido" })
      .optional(),
    municipalTaxCode: z.preprocess(
      (value) => normalizeMunicipalTaxCode(typeof value === "string" ? value : undefined),
      z
        .string()
        .regex(/^\d{1,7}$/, {
          message: "Código ISS municipal inválido",
        })
        .optional(),
    ),
    nbsCode: optionalText,
    pTotTribSn: optionalPercent,
    pTotTribFed: optionalPercent,
    pTotTribEst: optionalPercent,
    pTotTribMun: optionalPercent,
    irrfRetained: z.boolean().default(false),
    irrfRate: optionalPercent,
    csrfRetained: z.boolean().default(false),
    pisRetainedRate: optionalPercent,
    cofinsRetainedRate: optionalPercent,
    csllRetainedRate: optionalPercent,
    inssRetained: z.boolean().default(false),
    inssRate: optionalPercent,
    pisCofinsCst: z
      .string()
      .trim()
      .regex(/^\d{2}$/, { message: "CST PIS/COFINS inválido" })
      .default("00"),
    emitOwnPisCofins: z.boolean().default(false),
    cClassTrib: optionalDigits(/^\d{6}$/, "cClassTrib deve ter 6 dígitos"),
    cIndOp: optionalDigits(/^\d{6}$/, "cIndOp deve ter 6 dígitos"),
    cCredPres: optionalDigits(/^\d{2}$/, "cCredPres deve ter 2 dígitos"),
    pDifUf: optionalPercent,
    pDifMun: optionalPercent,
    pDifCbs: optionalPercent,
    cstReg: optionalDigits(/^\d{3}$/, "CST regular deve ter 3 dígitos"),
    cClassTribReg: optionalDigits(/^\d{6}$/, "cClassTrib regular deve ter 6 dígitos"),
    allowBcAdjustment: z.boolean().default(false),
    indDest: optionalText,
    finNfse: optionalText,
    indFinal: optionalText,
    isDefault: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    const resolvedCst = normalizeIbsCbsCst(data.ibsCbsCst ?? data.issqnCst, data.cClassTrib);

    if (data.cClassTrib && data.ibsCbsCst && data.cClassTrib.slice(0, 3) !== data.ibsCbsCst) {
      ctx.addIssue({
        code: "custom",
        message: `Os 3 primeiros dígitos do cClassTrib (${data.cClassTrib}) devem coincidir com o CST IBS/CBS (${data.ibsCbsCst}) — regra E0959.`,
        path: ["cClassTrib"],
      });
    }

    if (data.cstReg && data.cClassTribReg && data.cClassTribReg.slice(0, 3) !== data.cstReg) {
      ctx.addIssue({
        code: "custom",
        message: "Os 3 primeiros dígitos do cClassTrib regular devem coincidir com o CST regular (regra E0970).",
        path: ["cClassTribReg"],
      });
    }

    if (
      resolvedCst === "510" &&
      data.pDifUf === undefined &&
      data.pDifMun === undefined &&
      data.pDifCbs === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Para CST 510 (Diferimento), informe os percentuais de diferimento de IBS/CBS.",
        path: ["pDifCbs"],
      });
    }
  })
  .transform((data) => {
    const ibsCbsCst = normalizeIbsCbsCst(data.ibsCbsCst ?? data.issqnCst, data.cClassTrib);
    return {
      ...data,
      ibsCbsCst,
      issqnCst: ibsCbsCst,
    };
  });

export type IssuerServiceProfileInput = z.infer<typeof issuerServiceProfileSchema>;

export type IssuerServiceProfileFormState = {
  errors?: Record<string, string[] | undefined>;
  message?: string;
  success?: boolean;
};
