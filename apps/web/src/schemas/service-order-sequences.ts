import { z } from "zod";

export const serviceOrderSequenceSchema = z.object({
  companyId: z.uuid(),
  currentNumber: z.coerce.number().int().min(0),
});
