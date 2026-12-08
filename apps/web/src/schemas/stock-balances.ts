import { z } from "zod";

export const stockBalanceQuerySchema = z.object({
  locationId: z.uuid().optional(),
  productId: z.uuid().optional(),
  q: z.string().trim().optional(),
});

export type StockBalanceQuery = z.infer<typeof stockBalanceQuerySchema>;
