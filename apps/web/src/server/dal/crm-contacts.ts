import "server-only";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import { normalizeBrazilianPhoneToWhatsapp } from "@/lib/crm-helpers";
import type { CrmContactInput } from "@/schemas/crm-contacts";
import { db, type DbTransaction } from "@/server/db";
import { crmContacts } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmContactRecord = typeof crmContacts.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmContactsByAccountId(
  accountId: string,
): Promise<CrmContactRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmContacts)
    .where(
      and(
        eq(crmContacts.companyId, ctx.companyId),
        eq(crmContacts.accountId, accountId),
        isNull(crmContacts.archivedAt),
      ),
    )
    .orderBy(desc(crmContacts.isPrimary), desc(crmContacts.createdAt));
}

export async function listPrimaryCrmContactsByAccountIds(
  accountIds: string[],
): Promise<CrmContactRecord[]> {
  if (accountIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmContacts)
    .where(
      and(
        eq(crmContacts.companyId, ctx.companyId),
        inArray(crmContacts.accountId, accountIds),
        isNull(crmContacts.archivedAt),
      ),
    )
    .orderBy(desc(crmContacts.isPrimary), desc(crmContacts.createdAt));
}

export async function createCrmContactInternal(
  companyId: string,
  input: CrmContactInput,
  tx?: DbTransaction,
): Promise<CrmContactRecord> {
  const database = dbOrTx(tx);
  if (input.isPrimary) {
    await database
      .update(crmContacts)
      .set({ isPrimary: false, updatedAt: new Date() })
      .where(
        and(eq(crmContacts.companyId, companyId), eq(crmContacts.accountId, input.accountId)),
      );
  }
  const [created] = await database
    .insert(crmContacts)
    .values({
      companyId,
      accountId: input.accountId,
      name: input.name,
      roleTitle: input.roleTitle ?? null,
      phone: input.phone ?? null,
      whatsappNormalized: normalizeBrazilianPhoneToWhatsapp(input.phone),
      email: input.email || null,
      isPrimary: input.isPrimary,
      notes: input.notes ?? null,
    })
    .returning();
  return created;
}

export async function archiveCrmContactInternal(
  companyId: string,
  contactId: string,
  tx?: DbTransaction,
): Promise<CrmContactRecord | null> {
  const [updated] = await dbOrTx(tx)
    .update(crmContacts)
    .set({ archivedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(crmContacts.id, contactId), eq(crmContacts.companyId, companyId)))
    .returning();
  return updated ?? null;
}
