import { z } from "zod";

export const serviceOrderCommentSchema = z.object({
  serviceOrderId: z.uuid(),
  visibility: z.enum(["internal", "public"]).default("internal"),
  message: z.string().trim().min(1, "Digite uma mensagem").max(4000),
});

export type ServiceOrderCommentInput = z.infer<typeof serviceOrderCommentSchema>;
