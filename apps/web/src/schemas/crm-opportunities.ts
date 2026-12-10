import { z } from "zod";

export const crmSaleTypeSchema = z.enum([
  "product",
  "one_time_service",
  "recurring_service",
  "mixed",
]);

export const crmOpportunityStatusSchema = z.enum(["open", "won", "lost"]);

export const crmConversionStatusSchema = z.enum(["none", "pending_registration", "linked"]);

export const crmOpportunitySchema = z.object({
  pipelineId: z.uuid().optional(),
  stageId: z.uuid().optional(),
  accountId: z.uuid(),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  title: z.string().trim().min(2, "Informe o título da negociação.").max(180),
  saleType: crmSaleTypeSchema.default("product"),
  isInboxLead: z.boolean().default(false),
  estimatedOneTimeAmount: z.coerce.number().min(0).max(999999999).optional().nullable(),
  estimatedMrrAmount: z.coerce.number().min(0).max(999999999).optional().nullable(),
  expectedCloseDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data prevista inválida.")
    .optional()
    .nullable()
    .or(z.literal("")),
  origin: z.string().trim().max(48).default("manual"),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export type CrmOpportunityInput = z.infer<typeof crmOpportunitySchema>;

export const crmMoveStageSchema = z.object({
  opportunityId: z.uuid(),
  targetStageId: z.uuid(),
  version: z.coerce.number().int().min(1),
});

export const crmWinOpportunitySchema = z.object({
  opportunityId: z.uuid(),
  version: z.coerce.number().int().min(1),
  idempotencyKey: z.string().trim().min(8).max(120),
  saleType: crmSaleTypeSchema.optional(),
  document: z.string().trim().max(32).optional().nullable(),
  personType: z.enum(["individual", "organization"]).optional().nullable(),
  legalName: z.string().trim().max(180).optional().nullable(),
  tradeName: z.string().trim().max(180).optional().nullable(),
  email: z
    .string()
    .trim()
    .email("E-mail inválido.")
    .max(255)
    .optional()
    .nullable()
    .or(z.literal("")),
  phone: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export type CrmWinOpportunityInput = z.infer<typeof crmWinOpportunitySchema>;

export const crmLoseOpportunitySchema = z.object({
  opportunityId: z.uuid(),
  version: z.coerce.number().int().min(1),
  lossReasonId: z.uuid("Selecione o motivo da perda."),
  lossNotes: z.string().trim().max(2000).optional().nullable(),
});

export const crmReopenOpportunitySchema = z.object({
  opportunityId: z.uuid(),
  version: z.coerce.number().int().min(1),
  targetStageId: z.uuid().optional(),
  reason: z.string().trim().max(500).optional().nullable(),
});
