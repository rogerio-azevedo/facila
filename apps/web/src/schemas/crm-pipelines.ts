import { z } from "zod";

export const crmPipelineSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do funil.").max(100),
  description: z.string().trim().max(500).optional().nullable(),
  isDefault: z.boolean().optional(),
  position: z.coerce.number().int().min(0).max(999).optional(),
});

export type CrmPipelineInput = z.infer<typeof crmPipelineSchema>;
