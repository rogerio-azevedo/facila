import { z } from "zod";

export const crmProposalStatusSchema = z.enum([
  "draft",
  "sent",
  "viewed",
  "accepted",
  "rejected",
  "expired",
  "superseded",
]);

export const crmProposalSchema = z.object({
  opportunityId: z.uuid(),
  title: z.string().trim().min(2, "Informe o título da proposta.").max(180),
  validUntil: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de validade inválida.")
    .optional()
    .nullable()
    .or(z.literal("")),
  discountAmount: z.coerce.number().min(0).max(999999999).default(0),
  paymentMethod: z
    .enum(["pix", "boleto", "transfer", "cash", "credit_card", "debit_card", "other"])
    .default("boleto"),
  installmentsCount: z.coerce.number().int().min(1).max(60).default(1),
  paymentTerms: z.string().trim().max(1000).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export type CrmProposalInput = z.infer<typeof crmProposalSchema>;

export const publicProposalAcceptSchema = z.object({
  token: z.string().trim().min(16).max(128),
  acceptedByName: z.string().trim().min(2, "Informe seu nome completo.").max(140),
  acceptedByDocument: z.string().trim().max(24).optional().nullable(),
});

export const publicProposalRejectSchema = z.object({
  token: z.string().trim().min(16).max(128),
  reason: z.string().trim().min(3, "Informe o motivo ou ajuste desejado.").max(2000),
});
