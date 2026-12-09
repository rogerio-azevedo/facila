"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { can } from "@/server/policies";

/**
 * Registra na trilha de auditoria que o vendedor abriu o atalho do WhatsApp ou ligação —
 * distinguindo explicitamente "atalho aberto" de "contato efetivamente registrado/concluído".
 */
export async function logCrmContactShortcutAction(input: {
  accountId: string;
  opportunityId?: string | null;
  channel: "whatsapp" | "phone";
}): Promise<{ success: true }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const session = await auth();
  await appendCrmEventInternal(ctx.companyId, {
    accountId: input.accountId,
    opportunityId: input.opportunityId ?? null,
    actorUserId: ctx.userId,
    actorLabel: session?.user?.name ?? session?.user?.email ?? null,
    eventType: input.channel === "whatsapp" ? "whatsapp_shortcut_opened" : "phone_shortcut_opened",
    summary:
      input.channel === "whatsapp"
        ? "Atalho de WhatsApp aberto pelo vendedor (aguardando registro do resultado)."
        : "Atalho de ligação aberto pelo vendedor (aguardando registro do resultado).",
  });

  if (input.opportunityId) {
    revalidatePath(`/crm/opportunities/${input.opportunityId}`);
  }
  revalidatePath(`/crm/accounts/${input.accountId}`);
  return { success: true };
}
