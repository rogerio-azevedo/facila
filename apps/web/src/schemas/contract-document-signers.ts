import { z } from "zod";

import { digitsOnly, isValidCpf } from "@/lib/validate-document";

export const contractSignerRoleSchema = z.enum([
  "contractor",
  "client",
  "legal_representative",
  "guarantor",
  "witness",
  "other",
]);

export type ContractSignerRole = z.infer<typeof contractSignerRoleSchema>;

export const contractSignerStatusSchema = z.enum([
  "pending",
  "invited",
  "viewed",
  "otp_verified",
  "signed",
  "rejected",
]);

export type ContractSignerStatus = z.infer<typeof contractSignerStatusSchema>;

export const contractSignerAuthMethodSchema = z.enum([
  "email_otp",
  "email_otp_selfie",
  "company_user_a1",
]);

export type ContractSignerAuthMethod = z.infer<typeof contractSignerAuthMethodSchema>;

export const contractDocumentSignerSchema = z
  .object({
    role: contractSignerRoleSchema.default("client"),
    roleLabel: z
      .string()
      .trim()
      .max(100)
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v || v === "" ? null : v)),
    name: z.string().trim().min(2, "Informe o nome do signatário").max(180),
    email: z
      .email("Informe um e-mail válido")
      .trim()
      .transform((v) => v.toLowerCase()),
    phoneWhatsapp: z
      .string()
      .trim()
      .max(32)
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v || v === "" ? null : v)),
    documentCpf: z
      .string()
      .trim()
      .max(24)
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v || v === "" ? null : digitsOnly(v))),
    companyName: z
      .string()
      .trim()
      .max(180)
      .optional()
      .nullable()
      .or(z.literal(""))
      .transform((v) => (!v || v === "" ? null : v)),
    signOrder: z.coerce.number().int().min(1).max(20).default(1),
    authMethod: contractSignerAuthMethodSchema.default("email_otp"),
  })
  .superRefine((data, ctx) => {
    if (data.documentCpf && (data.documentCpf.length !== 11 || !isValidCpf(data.documentCpf))) {
      ctx.addIssue({
        code: "custom",
        path: ["documentCpf"],
        message: "CPF inválido",
      });
    }
  });

export type ContractDocumentSignerInput = z.infer<typeof contractDocumentSignerSchema>;

export const publicRequestOtpSchema = z.object({
  token: z.string().trim().min(16).max(128),
});

export const publicVerifyOtpSchema = z.object({
  token: z.string().trim().min(16).max(128),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Informe o código numérico de 6 dígitos"),
});

export const publicSignDocumentSchema = z
  .object({
    token: z.string().trim().min(16).max(128),
    signerName: z.string().trim().min(2, "Informe seu nome completo").max(180),
    documentCpf: z
      .string()
      .trim()
      .min(11, "Informe seu CPF")
      .transform((v) => digitsOnly(v)),
    signatureType: z.enum(["drawn", "typed"]),
    signatureDataUrl: z.string().max(400_000).optional().nullable(),
    signatureDisplayText: z.string().trim().max(160).optional().nullable(),
    selfieDataUrl: z.string().max(3_500_000).optional().nullable(),
    idDocDataUrl: z.string().max(3_500_000).optional().nullable(),
    acceptedLegalTerms: z.literal(true, {
      error: "Você precisa confirmar a ciência e concordância jurídica para assinar.",
    }),
    geolocation: z
      .object({
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyMeters: z.number().min(0).optional(),
      })
      .optional()
      .nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.documentCpf.length !== 11 || !isValidCpf(data.documentCpf)) {
      ctx.addIssue({
        code: "custom",
        path: ["documentCpf"],
        message: "Informe um CPF válido (11 dígitos)",
      });
    }
    if (data.signatureType === "drawn") {
      if (!data.signatureDataUrl?.startsWith("data:image/png;base64,")) {
        ctx.addIssue({
          code: "custom",
          path: ["signatureDataUrl"],
          message: "Desenhe sua assinatura no quadro antes de confirmar",
        });
      }
    } else if (!data.signatureDisplayText || data.signatureDisplayText.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["signatureDisplayText"],
        message: "Informe o texto da sua assinatura tipográfica",
      });
    }
  });

export type PublicSignDocumentInput = z.infer<typeof publicSignDocumentSchema>;

export const publicRejectDocumentSchema = z.object({
  token: z.string().trim().min(16).max(128),
  reason: z.string().trim().min(5, "Explique brevemente o motivo da recusa ou ajuste").max(1000),
});

export const contractorOneClickSignSchema = z
  .object({
    documentId: z.uuid(),
    signerId: z.uuid(),
    signerName: z.string().trim().min(2, "Informe o nome completo").max(180),
    documentCpf: z
      .string()
      .trim()
      .min(11, "Informe o CPF")
      .transform((v) => digitsOnly(v)),
    signatureDisplayText: z.string().trim().min(2).max(160).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.documentCpf.length !== 11 || !isValidCpf(data.documentCpf)) {
      ctx.addIssue({
        code: "custom",
        path: ["documentCpf"],
        message: "CPF inválido",
      });
    }
  });

export type ContractorOneClickSignInput = z.infer<typeof contractorOneClickSignSchema>;

export const CONTRACT_SIGNER_ROLE_LABELS: Record<ContractSignerRole, string> = {
  contractor: "Contratada",
  client: "Contratante / Cliente",
  legal_representative: "Representante Legal",
  guarantor: "Fiador / Avalista",
  witness: "Testemunha",
  other: "Signatário",
};

export const CONTRACT_SIGNER_STATUS_LABELS: Record<ContractSignerStatus, string> = {
  pending: "Aguardando turno",
  invited: "Convite enviado",
  viewed: "Visualizou",
  otp_verified: "Código validado",
  signed: "Assinado",
  rejected: "Recusado",
};
