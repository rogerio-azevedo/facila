"use server";

import { stockBalanceQuerySchema } from "@/schemas/stock-balances";
import { listStockBalances } from "@/server/dal/stock-balances";

export async function getStockBalancesAction(input: unknown) {
  const parsed = stockBalanceQuerySchema.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: "Filtro de saldo inválido." };
  }

  const balances = await listStockBalances({
    locationIds: parsed.data.locationId ? [parsed.data.locationId] : undefined,
    productId: parsed.data.productId,
  });

  return { balances };
}
