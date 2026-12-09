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

export type CrmOpportunityLinkInput = z.infer<typeof crmOpportunityLinkSchema>;
