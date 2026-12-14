import { z } from "zod";

import { digitsOnly, isValidCpf } from "@/lib/validate-document";

const optionalTrimmed = (max: number) =>
  z
    .string()
    .max(max)
    .trim()
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (!v || v === "" ? null : v));

const optionalUuid = z
  .union([z.uuid(), z.literal(""), z.null()])
  .optional()
  .transform((v) => (!v || v === "" ? null : v));

export const companyContractSettingsSchema = z
  .object({
    codePrefix: z
      .string()
      .trim()
      .min(1, "Informe o prefixo")
      .max(12, "Prefixo com no máximo 12 caracteres")
      .regex(/^[A-Za-z0-9_-]+$/, "Use apenas letras, números, hífen ou sublinhado")
      .transform((v) => v.toUpperCase())
      .default("CTR"),
    defaultForumCity: optionalTrimmed(120),
    defaultForumState: z
      .string()
      .trim()
      .max(2)
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v || v === "" ? null : v.toUpperCase())),
    legalRepName: optionalTrimmed(160),
    legalRepCpf: optionalTrimmed(24),
    legalRepRole: optionalTrimmed(100),
    legalRepEmail: z
      .union([z.email("E-mail do representante inválido"), z.literal(""), z.null()])
      .optional()
      .transform((v) => (!v || v === "" ? null : v.trim().toLowerCase())),
    defaultPadesIssuerId: optionalUuid,
    sealWithPlatformCertificate: z.boolean().default(true),
    autoActivateContractOnSign: z.boolean().default(false),
    defaultExpirationDays: z.coerce.number().int().min(1).max(365).default(30),
    expiryAlertDays: z
      .array(z.coerce.number().int().min(1).max(365))
      .max(6)
      .default([60, 30, 15]),
    signatureReminderDays: z
      .array(z.coerce.number().int().min(1).max(90))
      .max(6)
      .default([3, 7]),
  })
  .superRefine((data, ctx) => {
    if (data.legalRepCpf) {
      const digits = digitsOnly(data.legalRepCpf);
      if (digits.length !== 11 || !isValidCpf(digits)) {
        ctx.addIssue({
          code: "custom",
          path: ["legalRepCpf"],
          message: "CPF do representante legal inválido",
        });
      }
    }
  });

export type CompanyContractSettingsInput = z.infer<typeof companyContractSettingsSchema>;
