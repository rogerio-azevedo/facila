import { z } from "zod";

export const fiscalSequenceSetSchema = z.object({
  issuerId: z.uuid(),
  environment: z.enum(["homologacao", "producao"]),
  model: z.enum(["55"]).default("55"),
  series: z.coerce.number().int().min(1).max(999),
  nextNumber: z.coerce.number().int().min(1).max(999_999_999),
});

export type FiscalSequenceSetInput = z.infer<typeof fiscalSequenceSetSchema>;
