import { z } from "zod";

export const crmOpportunityLinkTargetSchema = z.enum([
  "sales_order",
  "contract",
  "service_order",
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
});

export const crmCreateDraftSalesOrderFromCrmSchema = z.object({
  opportunityId: z.uuid(),
  proposalId: z.uuid(),
});

export type CrmOpportunityLinkInput = z.infer<typeof crmOpportunityLinkSchema>;
export type CrmCreateServiceOrderFromCrmInput = z.infer<typeof crmCreateServiceOrderFromCrmSchema>;
export type CrmCreateDraftSalesOrderFromCrmInput = z.infer<
  typeof crmCreateDraftSalesOrderFromCrmSchema
>;
