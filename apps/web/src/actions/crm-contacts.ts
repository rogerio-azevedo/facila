"use server";

import { revalidatePath } from "next/cache";

import { crmContactSchema } from "@/schemas/crm-contacts";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getCrmAccountByIdInternal } from "@/server/dal/crm-accounts";
import { archiveCrmContactInternal, createCrmContactInternal } from "@/server/dal/crm-contacts";
import { can } from "@/server/policies";

export async function createCrmContactAction(
  input: unknown,
): Promise<{ success: true; contactId: string } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmContactSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Contato inválido." };
  }

  const account = await getCrmAccountByIdInternal(ctx.companyId, parsed.data.accountId);
  if (!account) return { success: false, error: "Ficha comercial não encontrada." };
  if (!can(ctx, "crm:manage-team") && account.ownerUserId && account.ownerUserId !== ctx.userId) {
    return { success: false, error: "Sem permissão nesta ficha comercial." };
  }

  const created = await createCrmContactInternal(ctx.companyId, parsed.data);
  revalidatePath(`/crm/accounts/${parsed.data.accountId}`);
  return { success: true, contactId: created.id };
}

export async function archiveCrmContactAction(
  contactId: string,
  accountId: string,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const account = await getCrmAccountByIdInternal(ctx.companyId, accountId);
  if (!account) return { success: false, error: "Ficha comercial não encontrada." };
  if (!can(ctx, "crm:manage-team") && account.ownerUserId && account.ownerUserId !== ctx.userId) {
    return { success: false, error: "Sem permissão nesta ficha comercial." };
  }

  await archiveCrmContactInternal(ctx.companyId, contactId);
  revalidatePath(`/crm/accounts/${accountId}`);
  return { success: true };
}
