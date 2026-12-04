import { z } from "zod";

import { digitsOnly, isValidCnpj } from "@/lib/validate-document";

export const companyNameSchema = z.object({
  name: z
    .string()
    .min(2, { error: "Nome da empresa deve ter ao menos 2 caracteres" })
    .max(200)
    .trim(),
});

export const companySlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, { error: "Slug deve ter ao menos 2 caracteres" })
  .max(80, { error: "Slug deve ter no máximo 80 caracteres" })
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    error: "Slug deve conter apenas letras minúsculas, números e hífens",
  });

export const createCompanySchema = companyNameSchema;

export const companyProfileSchema = z.object({
  name: z
    .string()
    .min(2, { error: "Nome da empresa deve ter ao menos 2 caracteres" })
    .max(200)
    .trim(),
  legalName: z
    .string()
    .max(200)
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v)),
  document: z
    .string()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => {
      const digits = digitsOnly(v ?? "");
      return digits === "" ? null : digits;
    })
    .refine((v) => v === null || (v.length === 14 && isValidCnpj(v)), {
      message: "CNPJ inválido",
    }),
  email: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v.toLowerCase()))
    .pipe(z.email({ error: "E-mail inválido" }).nullable()),
  phone: z
    .string()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => {
      const digits = digitsOnly(v ?? "");
      return digits === "" ? null : digits;
    }),
  logoUrl: z
    .string()
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v ? null : v))
    .pipe(z.url({ error: "URL do logo inválida" }).nullable()),
});

export const platformCreateCompanySchema = companyProfileSchema;

export const platformUpdateCompanySchema = companyProfileSchema.extend({
  slug: companySlugSchema,
});

export const deleteCompanySchema = z.object({
  companyId: z.uuid({ error: "Empresa inválida" }),
  confirmSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, { error: "Digite o slug da empresa para confirmar" }),
});

export const actAsCompanySchema = z.object({
  companyId: z.uuid(),
});

export type CompanyNameInput = z.infer<typeof companyNameSchema>;
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;
export type CompanyProfileInput = z.infer<typeof companyProfileSchema>;
export type PlatformCreateCompanyInput = z.infer<typeof platformCreateCompanySchema>;
export type PlatformUpdateCompanyInput = z.infer<typeof platformUpdateCompanySchema>;
export type DeleteCompanyInput = z.infer<typeof deleteCompanySchema>;
export type ActAsCompanyInput = z.infer<typeof actAsCompanySchema>;

export type CompanyProfileFormState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  message?: string;
  success?: boolean;
};

export type PlatformCompanyActionState = {
  errors?: Record<string, string[] | undefined> & { form?: string[] };
  success?: boolean;
  inviteUrl?: string;
  companyId?: string;
};
