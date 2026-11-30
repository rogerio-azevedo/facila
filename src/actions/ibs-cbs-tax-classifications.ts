"use server";

import { ibsCbsTaxClassificationSearchSchema } from "@/schemas/ibs-cbs-tax-classifications";
import { searchIbsCbsTaxClassifications } from "@/server/dal/ibs-cbs-tax-classifications";

export async function searchIbsCbsTaxClassificationsAction(input: unknown) {
  const parsed = ibsCbsTaxClassificationSearchSchema.parse(input);
  return searchIbsCbsTaxClassifications(parsed);
}
