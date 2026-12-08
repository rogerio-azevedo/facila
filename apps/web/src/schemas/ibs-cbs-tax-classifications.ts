import { z } from "zod";

export const ibsCbsTaxClassificationSearchSchema = z.object({
  q: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  cst: z
    .string()
    .optional()
    .transform((value) => value?.trim() || undefined),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type IbsCbsTaxClassificationSearchInput = z.infer<
  typeof ibsCbsTaxClassificationSearchSchema
>;
