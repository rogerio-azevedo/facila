import { z } from "zod";

export const crmOpportunityLinkTargetSchema = z.enum([
  "sales_order",
  "contract",
  "service_order",
  "account_receivable",
]);

export const crmOpportunityLinkSchema = z.object({
  opportunityId: z.uuid(),
  targetType: crmOpportunityLinkTargetSchema,
  targetId: z.uuid(),
  proposalId: z.uuid().optional().nullable(),
});

export const crmCreateServiceOrderFromCrmSchema = z.object({
  opportunityId: z.uuid(),
  proposalId: z.uuid().optional().nullable(),
  title: z.string().trim().max(180).default(""),
  description: z.string().trim().max(4000).optional().nullable(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  itemScope: z.enum(["all_one_time", "services_only", "selected_items"]).optional(),
  selectedProposalItemIds: z.array(z.uuid()).optional(),
  allowDuplicate: z.boolean().optional(),
});

export const crmCreateDraftSalesOrderFromCrmSchema = z.object({
  opportunityId: z.uuid(),
  proposalId: z.uuid(),
  allowDuplicate: z.boolean().optional(),
});

export const crmCreateDirectServiceReceivablesFromCrmSchema = z.object({
  opportunityId: z.uuid(),
  proposalId: z.uuid(),
  firstDueDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data do primeiro vencimento."),
  installmentsCount: z.coerce.number().int().min(1).max(36).optional(),
  paymentMethod: z
    .enum(["pix", "boleto", "transfer", "cash", "credit_card", "debit_card", "other"])
    .optional(),
  description: z.string().trim().max(240).optional().nullable(),
  allowDuplicate: z.boolean().optional(),
});

export type CrmOpportunityLinkInput = z.infer<typeof crmOpportunityLinkSchema>;
export type CrmCreateServiceOrderFromCrmInput = z.infer<typeof crmCreateServiceOrderFromCrmSchema>;
export type CrmCreateDraftSalesOrderFromCrmInput = z.infer<
  typeof crmCreateDraftSalesOrderFromCrmSchema
>;
export type CrmCreateDirectServiceReceivablesFromCrmInput = z.infer<
  typeof crmCreateDirectServiceReceivablesFromCrmSchema
>;
