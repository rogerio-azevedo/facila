import "server-only";

import { asc, eq, ilike, or } from "drizzle-orm";

import type { IbsCbsPresumedCreditSearchInput } from "@/schemas/ibs-cbs-presumed-credits";
import { db } from "@/server/db";
import { ibsCbsPresumedCredits } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type IbsCbsPresumedCreditRecord = typeof ibsCbsPresumedCredits.$inferSelect;

export async function listIbsCbsPresumedCredits(
  input?: Partial<IbsCbsPresumedCreditSearchInput>,
): Promise<IbsCbsPresumedCreditRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const q = input?.q?.trim() ?? "";
  const limit = input?.limit ?? 20;

  if (!q) {
    return db
      .select()
      .from(ibsCbsPresumedCredits)
      .orderBy(asc(ibsCbsPresumedCredits.code))
      .limit(limit);
  }

  return db
    .select()
    .from(ibsCbsPresumedCredits)
    .where(
      or(
        ilike(ibsCbsPresumedCredits.code, `%${q}%`),
        ilike(ibsCbsPresumedCredits.name, `%${q}%`),
        ilike(ibsCbsPresumedCredits.description, `%${q}%`),
      ),
    )
    .orderBy(asc(ibsCbsPresumedCredits.code))
    .limit(limit);
}

export async function getIbsCbsPresumedCreditByCode(
  code: string,
): Promise<IbsCbsPresumedCreditRecord | null> {
  const row = await db.query.ibsCbsPresumedCredits.findFirst({
    where: eq(ibsCbsPresumedCredits.code, code),
  });

  return row ?? null;
}
