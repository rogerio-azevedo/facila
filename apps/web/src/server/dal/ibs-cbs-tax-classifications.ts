import "server-only";

import { and, asc, eq, ilike, or } from "drizzle-orm";

import type { IbsCbsTaxClassificationSearchInput } from "@/schemas/ibs-cbs-tax-classifications";
import { db } from "@/server/db";
import { ibsCbsTaxClassifications } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type IbsCbsTaxClassificationRecord = typeof ibsCbsTaxClassifications.$inferSelect;

export async function searchIbsCbsTaxClassifications(
  input: IbsCbsTaxClassificationSearchInput,
): Promise<IbsCbsTaxClassificationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const conditions = [eq(ibsCbsTaxClassifications.appliesToServices, true)];

  if (input.cst) {
    conditions.push(eq(ibsCbsTaxClassifications.cst, input.cst));
  }

  if (input.q) {
    conditions.push(
      or(
        ilike(ibsCbsTaxClassifications.code, `%${input.q}%`),
        ilike(ibsCbsTaxClassifications.name, `%${input.q}%`),
        ilike(ibsCbsTaxClassifications.description, `%${input.q}%`),
      )!,
    );
  }

  return db
    .select()
    .from(ibsCbsTaxClassifications)
    .where(and(...conditions))
    .orderBy(asc(ibsCbsTaxClassifications.code))
    .limit(input.limit);
}

export async function getIbsCbsTaxClassificationByCode(
  code: string,
): Promise<IbsCbsTaxClassificationRecord | null> {
  const row = await db.query.ibsCbsTaxClassifications.findFirst({
    where: eq(ibsCbsTaxClassifications.code, code),
  });

  return row ?? null;
}
