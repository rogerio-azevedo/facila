"use server";

import { revalidatePath } from "next/cache";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  listMobileSessionsForCompany,
  revokeMobileSessionById,
} from "@/server/dal/mobile-sessions";
import { can } from "@/server/policies";

export async function revokeCompanyMobileSessionAction(
  sessionId: string,
  targetUserId: string,
): Promise<{ success?: boolean; error?: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-members:manage")) {
    throw new ForbiddenError();
  }

  const sessions = await listMobileSessionsForCompany(ctx.companyId);
  const owned = sessions.find((s) => s.id === sessionId && s.userId === targetUserId);
  if (!owned) {
    return { error: "Sessão mobile não encontrada." };
  }

  await revokeMobileSessionById(owned.id, owned.userId);
  revalidatePath("/service-orders/settings/ai");
  return { success: true };
}
