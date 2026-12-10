import { z } from "zod";

import { digitsOnly, isValidCnpj, isValidCpf } from "@/lib/validate-document";

export const crmAccountSchema = z
  .object({
    name: z.string().trim().min(2, "Informe o nome do prospect ou empresa.").max(180),
    tradeName: z.string().trim().max(180).optional().nullable(),
    ownerUserId: z.string().trim().min(1).optional().nullable(),
    personType: z.enum(["individual", "organization"]).optional().nullable(),
    document: z.string().trim().max(32).optional().nullable(),
    origin: z.string().trim().max(48).default("manual"),
    segment: z.string().trim().max(80).optional().nullable(),
    phone: z.string().trim().max(40).optional().nullable(),
    email: z
      .string()
      .trim()
      .email("E-mail inválido.")
      .max(255)
      .optional()
      .nullable()
      .or(z.literal("")),
    website: z.string().trim().max(255).optional().nullable(),
    notes: z.string().trim().max(4000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const rawDoc = data.document?.trim();
    if (!rawDoc) return;
    const digits = digitsOnly(rawDoc);
    if (digits.length === 11) {
      if (!isValidCpf(digits)) {
        ctx.addIssue({
          code: "custom",
          path: ["document"],
          message: "CPF inválido.",
        });
      }
    } else if (digits.length === 14) {
      if (!isValidCnpj(digits)) {
        ctx.addIssue({
          code: "custom",
          path: ["document"],
          message: "CNPJ inválido.",
        });
      }
    } else {
      ctx.addIssue({
        code: "custom",
        path: ["document"],
        message: "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.",
      });
    }
  });

export type CrmAccountInput = z.infer<typeof crmAccountSchema>;

export function normalizeOptionalAccountDocument(raw: string | null | undefined): {
  normalizedDocument: string | null;
  inferredPersonType: "individual" | "organization" | null;
} {
  if (!raw?.trim()) {
    return { normalizedDocument: null, inferredPersonType: null };
  }
  const digits = digitsOnly(raw);
  if (digits.length === 11 && isValidCpf(digits)) {
    return { normalizedDocument: digits, inferredPersonType: "individual" };
  }
  if (digits.length === 14 && isValidCnpj(digits)) {
    return { normalizedDocument: digits, inferredPersonType: "organization" };
  }
  return { normalizedDocument: null, inferredPersonType: null };
}
