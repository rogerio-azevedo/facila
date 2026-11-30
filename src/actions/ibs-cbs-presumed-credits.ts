"use server";

import { ibsCbsPresumedCreditSearchSchema } from "@/schemas/ibs-cbs-presumed-credits";
import { listIbsCbsPresumedCredits } from "@/server/dal/ibs-cbs-presumed-credits";

export async function listIbsCbsPresumedCreditsAction(input?: unknown) {
  const parsed = ibsCbsPresumedCreditSearchSchema.parse(input ?? {});
  return listIbsCbsPresumedCredits(parsed);
}
