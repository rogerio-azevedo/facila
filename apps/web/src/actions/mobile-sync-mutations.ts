"use server";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { findMobileSyncMutation } from "@/server/dal/mobile-sync-mutations";
import { can } from "@/server/policies";

export async function checkMobileSyncMutationAppliedAction(
  clientMutationId: string,
): Promise<{ applied: boolean }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  const found = await findMobileSyncMutation(ctx.companyId, clientMutationId);
  return { applied: Boolean(found) };
}
