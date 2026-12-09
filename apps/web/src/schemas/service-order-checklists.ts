import { z } from "zod";

export const serviceOrderChecklistAnswerSchema = z.object({
  checklistId: z.uuid(),
  itemId: z.string().min(1),
  status: z.enum(["pending", "ok", "fail", "na"]),
  value: z.union([z.string(), z.number(), z.null()]).optional(),
  note: z.string().trim().max(1000).optional().nullable(),
});

export type ServiceOrderChecklistAnswerInput = z.infer<
  typeof serviceOrderChecklistAnswerSchema
>;
