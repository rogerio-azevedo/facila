import { z } from "zod";

export const serviceOrderAttachmentKindSchema = z.enum([
  "photo_before",
  "photo_during",
  "photo_after",
  "photo_annotated",
  "voice_audio",
  "signature",
  "report_pdf",
  "document",
]);

export const serviceOrderAttachmentMetaSchema = z.object({
  serviceOrderId: z.uuid(),
  kind: serviceOrderAttachmentKindSchema.default("photo_after"),
  visibility: z.enum(["internal", "public"]).default("public"),
  caption: z.string().trim().max(300).optional().nullable(),
});
