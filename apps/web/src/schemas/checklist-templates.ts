import { serviceOrderSegmentPackSchema } from "@facila/shared";
import { z } from "zod";

export const checklistTemplateItemZodSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(2, "Descrição do item obrigatória").max(200),
  type: z.enum(["ok_fail", "text", "number", "select", "photo"]).default("ok_fail"),
  required: z.boolean().default(true),
  options: z.array(z.string().trim().min(1)).optional(),
  onFail: z
    .object({
      requirePhoto: z.boolean().optional(),
      requireNote: z.boolean().optional(),
      suggestFollowUp: z.boolean().optional(),
    })
    .optional(),
});

export const checklistTemplateSchema = z.object({
  name: z.string().trim().min(2, "Nome do checklist é obrigatório").max(140),
  description: z.string().trim().max(1000).optional().nullable(),
  segmentPack: serviceOrderSegmentPackSchema.optional().nullable(),
  itemsSchema: z
    .array(checklistTemplateItemZodSchema)
    .min(1, "Adicione ao menos 1 item ao checklist"),
  active: z.boolean().default(true),
});

export type ChecklistTemplateInput = z.infer<typeof checklistTemplateSchema>;
