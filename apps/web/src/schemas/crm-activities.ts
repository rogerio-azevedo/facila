import { z } from "zod";

export const crmActivityTypeSchema = z.enum([
  "call",
  "whatsapp",
  "email",
  "visit",
  "meeting",
  "task",
  "note",
]);

export const crmActivityStatusSchema = z.enum(["pending", "completed", "canceled"]);

export const crmActivitySchema = z.object({
  accountId: z.uuid(),
  opportunityId: z.uuid().optional().nullable(),
  ownerUserId: z.string().trim().min(1).optional().nullable(),
  type: crmActivityTypeSchema.default("task"),
  status: crmActivityStatusSchema.default("pending"),
  title: z.string().trim().min(2, "Descreva a atividade.").max(180),
  dueAt: z.string().trim().optional().nullable(),
  outcome: z.string().trim().max(48).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
  aiVoiceTranscript: z.string().trim().max(8000).optional().nullable(),
});

export type CrmActivityInput = z.infer<typeof crmActivitySchema>;

export const crmCompleteActivitySchema = z.object({
  activityId: z.uuid(),
  outcome: z.string().trim().max(48).optional().nullable(),
  notes: z.string().trim().max(4000).optional().nullable(),
});
