import { z } from "zod";

import {
  deriveDefaultPisCofinsRegime,
  deriveOpSimpNacFromTaxRegime,
  deriveTaxRegimeFromOpSimpNac,
  type IssuerIbsCbsRegime,
  type IssuerPisCofinsRegime,
} from "@/lib/nfse-tributacao-options";
import { digitsOnly, isValidCnpj } from "@/lib/validate-document";

export const issuerStatusSchema = z.enum(["active", "inactive"]);
export const issuerEnvironmentSchema = z.enum(["homologacao", "producao"]);
export const issuerTaxRegimeSchema = z.enum([
  "mei",
  "simples_nacional",
  "lucro_presumido",
  "lucro_real",
]);
export const issuerPisCofinsRegimeSchema = z.enum(["none", "cumulativo", "nao_cumulativo"]);
export const issuerIbsCbsRegimeSchema = z.enum([
  "regular",
  "simples_inside",
  "simples_outside",
  "mei_exempt",
]);

export const issuerCertificateModeSchema = z.enum([
  "own_a1",
  "delegated_issuer",
  "platform_proxy",
]);

export const issuerProxyStatusSchema = z.enum([
  "pending_grant",
  "pending_acceptance",
  "active",
  "expired",
  "revoked",
]);

export const issuerCnaeInputSchema = z.object({
  code: z
    .string()
    .min(1, { error: "CNAE obrigatório" })
    .transform(digitsOnly)
    .refine((v) => v.length === 7, { message: "CNAE deve ter 7 dígitos" }),
  isPrimary: z.boolean().default(false),
});

const issuerBaseSchema = z.object({
  legalName: z.string().min(1, { error: "Razão social obrigatória" }).max(200).trim(),
  tradeName: z.string().max(200).trim().optional().or(z.literal("")),
  cnpj: z
    .string()
    .min(1, { error: "CNPJ obrigatório" })
    .transform(digitsOnly)
    .refine((v) => v.length === 14 && isValidCnpj(v), { message: "CNPJ inválido" }),
  municipalRegistration: z.string().max(20).trim().optional().or(z.literal("")),
  stateRegistration: z.string().max(20).trim().optional().or(z.literal("")),
  codMunicipioIbge: z
    .string()
    .min(1, { error: "Município obrigatório" })
    .transform(digitsOnly)
    .refine((v) => v.length === 7, { message: "Código IBGE inválido" }),
  email: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((v) => (v === "" ? undefined : v))
    .pipe(z.email({ error: "E-mail inválido" }).optional()),
  phone: z
    .string()
    .optional()
    .or(z.literal(""))
    .transform((v) => {
      const digits = digitsOnly(v ?? "");
      return digits === "" ? undefined : digits;
    }),
  opSimpNac: z.enum(["1", "2", "3"]).default("1"),
  taxRegime: issuerTaxRegimeSchema.optional(),
  pisCofinsRegime: issuerPisCofinsRegimeSchema.optional(),
  ibsCbsRegime: issuerIbsCbsRegimeSchema.optional(),
  regApTribSn: z
    .enum(["1", "2", "3"])
    .optional()
    .or(z.literal("")),
  regEspTrib: z.enum(["0", "1", "2", "3", "4", "5", "6"]).default("0"),
  incentivadorCultural: z.boolean().default(false),
  dpsSeries: z.string().min(1).max(5).default("1"),
  nextDpsNumber: z.coerce
    .number()
    .int({ message: "Próximo RPS deve ser um número inteiro" })
    .min(1, { message: "Próximo RPS deve ser no mínimo 1" }),
  environment: issuerEnvironmentSchema.default("homologacao"),
  certificateMode: issuerCertificateModeSchema.default("own_a1"),
  proxyIssuerId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v))
    .pipe(z.uuid({ error: "Emissor procurador inválido" }).nullable()),
  proxyCertificateId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v))
    .pipe(z.uuid({ error: "Certificado procurador inválido" }).nullable()),
  defaultBankAccountId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v))
    .pipe(z.uuid({ error: "Conta bancária inválida" }).nullable()),
  status: issuerStatusSchema.default("active"),
  isDefault: z.boolean().default(false),
  certificatePassword: z.string().optional().or(z.literal("")),
});

function transformIssuerBase(data: z.infer<typeof issuerBaseSchema>) {
  const taxRegime = data.taxRegime ?? deriveTaxRegimeFromOpSimpNac(data.opSimpNac);
  const opSimpNac = deriveOpSimpNacFromTaxRegime(taxRegime);
  const pisCofinsRegime: IssuerPisCofinsRegime =
    opSimpNac === "1"
      ? data.pisCofinsRegime && data.pisCofinsRegime !== "none"
        ? data.pisCofinsRegime
        : deriveDefaultPisCofinsRegime(taxRegime)
      : "none";
  const ibsCbsRegime: IssuerIbsCbsRegime =
    opSimpNac === "3"
      ? data.ibsCbsRegime === "simples_outside"
        ? "simples_outside"
        : "simples_inside"
      : opSimpNac === "2"
        ? "mei_exempt"
        : "regular";

  return {
    ...data,
    opSimpNac,
    taxRegime,
    pisCofinsRegime,
    ibsCbsRegime,
    tradeName: data.tradeName || undefined,
    municipalRegistration: data.municipalRegistration || undefined,
    stateRegistration: data.stateRegistration || undefined,
    regApTribSn: opSimpNac === "3" ? data.regApTribSn || undefined : undefined,
    proxyIssuerId: data.certificateMode === "delegated_issuer" ? data.proxyIssuerId : null,
    proxyCertificateId:
      data.certificateMode === "delegated_issuer" ? data.proxyCertificateId : null,
    certificatePassword: data.certificatePassword || undefined,
  };
}

function refineIssuerFiscalFields(
  data: z.infer<typeof issuerBaseSchema>,
  ctx: z.RefinementCtx,
) {
  const effectiveOpSimpNac = data.taxRegime
    ? deriveOpSimpNacFromTaxRegime(data.taxRegime)
    : data.opSimpNac;
  if (effectiveOpSimpNac === "3" && !data.regApTribSn) {
    ctx.addIssue({
      code: "custom",
      message: "Regime de apuração do Simples Nacional é obrigatório para ME/EPP",
      path: ["regApTribSn"],
    });
  }
  if (data.certificateMode === "delegated_issuer") {
    const hasProxyIssuer = Boolean(data.proxyIssuerId);
    const hasProxyCertificate = Boolean(data.proxyCertificateId);
    if (!hasProxyIssuer && !hasProxyCertificate) {
      ctx.addIssue({
        code: "custom",
        message: "Selecione o procurador (dono do certificado A1)",
        path: ["proxyIssuerId"],
      });
    } else if (hasProxyIssuer && hasProxyCertificate) {
      ctx.addIssue({
        code: "custom",
        message: "Selecione apenas um procurador (emissor ou certificado A1)",
        path: ["proxyIssuerId"],
      });
    }
  }
}

export const issuerUpdateSchema = issuerBaseSchema
  .superRefine(refineIssuerFiscalFields)
  .transform(transformIssuerBase);

export const issuerSchema = issuerBaseSchema
  .extend({
    cnaes: z.array(issuerCnaeInputSchema).min(1, { error: "Informe ao menos um CNAE" }),
  })
  .superRefine((data, ctx) => {
    const primaryCount = data.cnaes.filter((item) => item.isPrimary).length;
    if (primaryCount !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "Selecione exatamente um CNAE principal",
        path: ["cnaes"],
      });
    }

    refineIssuerFiscalFields(data, ctx);
  })
  .transform((data) => ({
    ...transformIssuerBase(data),
    cnaes: data.cnaes,
  }));

export type IssuerInput = z.infer<typeof issuerSchema>;
export type IssuerUpdateInput = z.infer<typeof issuerUpdateSchema>;
export type IssuerCnaeInput = z.infer<typeof issuerCnaeInputSchema>;

export const issuerProxyConfigSchema = z
  .object({
    certificateMode: issuerCertificateModeSchema,
    proxyIssuerId: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v ? null : v))
      .pipe(z.uuid({ error: "Emissor procurador inválido" }).nullable()),
    proxyCertificateId: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v ? null : v))
      .pipe(z.uuid({ error: "Certificado procurador inválido" }).nullable()),
    proxyAuthorizationStatus: issuerProxyStatusSchema.optional().nullable(),
    proxyAuthorizationExpiresAt: z
      .string()
      .trim()
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => {
        if (!v) return null;
        const parsed = new Date(`${v}T23:59:59.000Z`);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
      }),
    proxyAuthorizationProtocol: z
      .string()
      .max(120)
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v ? v : null)),
    proxyAuthorizationNotes: z
      .string()
      .max(500)
      .trim()
      .optional()
      .nullable()
      .transform((v) => (v ? v : null)),
  })
  .superRefine((data, ctx) => {
    if (data.certificateMode === "delegated_issuer") {
      const hasProxyIssuer = Boolean(data.proxyIssuerId);
      const hasProxyCertificate = Boolean(data.proxyCertificateId);
      if (!hasProxyIssuer && !hasProxyCertificate) {
        ctx.addIssue({
          code: "custom",
          message: "Selecione o procurador (dono do certificado A1)",
          path: ["proxyIssuerId"],
        });
      } else if (hasProxyIssuer && hasProxyCertificate) {
        ctx.addIssue({
          code: "custom",
          message: "Selecione apenas um procurador (emissor ou certificado A1)",
          path: ["proxyIssuerId"],
        });
      }
    }
    if (
      data.certificateMode === "delegated_issuer" &&
      data.proxyAuthorizationStatus === "active" &&
      !data.proxyAuthorizationExpiresAt
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Informe a data de validade da procuração cadastrada na Receita Federal",
        path: ["proxyAuthorizationExpiresAt"],
      });
    }
  });

export type IssuerProxyConfigInput = z.infer<typeof issuerProxyConfigSchema>;

const allowedPageSizes = [10, 20, 50] as const;

export const issuerListQuerySchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  taxRegime: issuerTaxRegimeSchema.optional(),
  certificateMode: issuerCertificateModeSchema.optional(),
  proxyStatus: issuerProxyStatusSchema.optional(),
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

export type IssuerListQuery = z.infer<typeof issuerListQuerySchema>;

export function parseIssuerListQuery(
  searchParams: Record<string, string | string[] | undefined>,
): IssuerListQuery {
  const get = (key: string) => {
    const value = searchParams[key];
    return typeof value === "string" ? value : undefined;
  };

  return issuerListQuerySchema.parse({
    q: get("q"),
    taxRegime: get("taxRegime"),
    certificateMode: get("certificateMode"),
    proxyStatus: get("proxyStatus"),
    page: get("page"),
    pageSize: get("pageSize"),
  });
}

export const issuerStatusLabels: Record<"active" | "inactive", string> = {
  active: "Ativo",
  inactive: "Inativo",
};

export const issuerEnvironmentLabels: Record<"homologacao" | "producao", string> = {
  homologacao: "Homologação",
  producao: "Produção",
};

export type IssuerFormState = {
  errors?: {
    issuer?: Record<string, string[] | undefined>;
    address?: Record<string, string[] | undefined>;
    form?: string[];
  };
  message?: string;
  success?: boolean;
  issuerId?: string;
  coordinates?: { latitude: number; longitude: number } | null;
};
