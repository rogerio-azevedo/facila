import { z } from "zod";

export const crmEventSchema = z.object({
  accountId: z.uuid().optional().nullable(),
  opportunityId: z.uuid().optional().nullable(),
  eventType: z.string().trim().min(2).max(64),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
  summary: z.string().trim().min(2).max(1000),
  metadata: z.record(z.string(), z.unknown()).optional().nullable(),
});

export type CrmEventInput = z.infer<typeof crmEventSchema>;
