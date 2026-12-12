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
  parentProposalId: z.uuid().optional().nullable(),
  title: z.string().trim().min(2, "Informe o título da proposta / orçamento.").max(180),
  validUntil: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de validade inválida.")
    .optional()
    .nullable()
    .or(z.literal("")),
  freightAmount: z.coerce.number().min(0).max(999999999).default(0),
  discountAmount: z.coerce.number().min(0).max(999999999).default(0),
  mrrDiscountAmount: z.coerce.number().min(0).max(999999999).default(0),
  paymentMethod: z
    .enum(["pix", "boleto", "transfer", "cash", "credit_card", "debit_card", "other"])
    .default("boleto"),
  installmentsCount: z.coerce.number().int().min(1).max(60).default(1),
  paymentTerms: z.string().trim().max(2000).optional().nullable(),
  scopeSummary: z.string().trim().max(4000).optional().nullable(),
  deliveryTerms: z.string().trim().max(240).optional().nullable(),
  warrantyTerms: z.string().trim().max(240).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
  internalNotes: z.string().trim().max(4000).optional().nullable(),
});

export const crmProposalStandaloneDraftSchema = crmProposalSchema.omit({ opportunityId: true });

export type CrmProposalInput = z.infer<typeof crmProposalSchema>;
export type CrmProposalStandaloneDraftInput = z.infer<typeof crmProposalStandaloneDraftSchema>;

export const publicProposalAcceptSchema = z.object({
  token: z.string().trim().min(16).max(128),
  acceptedByName: z.string().trim().min(2, "Informe seu nome completo.").max(140),
  acceptedByDocument: z.string().trim().max(24).optional().nullable(),
});

export const publicProposalRejectSchema = z.object({
  token: z.string().trim().min(16).max(128),
  reason: z.string().trim().min(3, "Informe o motivo ou ajuste desejado.").max(2000),
});
