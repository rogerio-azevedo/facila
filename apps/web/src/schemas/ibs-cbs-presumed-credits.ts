import { z } from "zod";

export const ibsCbsPresumedCreditSearchSchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type IbsCbsPresumedCreditSearchInput = z.infer<typeof ibsCbsPresumedCreditSearchSchema>;
