import { z } from "zod";

export const crmLossReasonSchema = z.object({
  name: z.string().trim().min(2, "Informe o motivo de perda.").max(100),
  position: z.coerce.number().int().min(0).max(999).optional(),
  isActive: z.boolean().default(true),
});

export type CrmLossReasonInput = z.infer<typeof crmLossReasonSchema>;
