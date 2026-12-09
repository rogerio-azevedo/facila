"use server";

import { requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import { serviceOrderSequences } from "@/server/db/schema";
import { eq } from "drizzle-orm";

export async function getCurrentServiceOrderSequenceAction() {
  const ctx = await requireCompanyContext();
  const row = await db.query.serviceOrderSequences.findFirst({
    where: eq(serviceOrderSequences.companyId, ctx.companyId),
  });
  return { currentNumber: row?.currentNumber ?? 0 };
}
