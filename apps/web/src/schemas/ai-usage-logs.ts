import { z } from "zod";

export const aiUsageLogQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export type AiUsageLogQuery = z.infer<typeof aiUsageLogQuerySchema>;
