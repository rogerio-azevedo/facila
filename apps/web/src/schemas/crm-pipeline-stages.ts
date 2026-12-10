import { z } from "zod";

export const crmStageKindSchema = z.enum(["open", "won", "lost"]);

export const crmPipelineStageSchema = z.object({
  pipelineId: z.uuid(),
  name: z.string().trim().min(2, "Informe o nome da etapa.").max(80),
  kind: crmStageKindSchema.default("open"),
  position: z.coerce.number().int().min(0).max(99),
  probabilityPercent: z.coerce.number().int().min(0).max(100).default(20),
  rottingDays: z.coerce.number().int().min(1).max(365).optional().nullable(),
  colorToken: z.enum(["sky", "primary", "warning", "success", "destructive"]).default("sky"),
});

export type CrmPipelineStageInput = z.infer<typeof crmPipelineStageSchema>;
