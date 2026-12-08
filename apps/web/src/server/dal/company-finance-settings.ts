import "server-only";

import { eq } from "drizzle-orm";

import type { CompanyFinanceSettingsInput } from "@/schemas/company-finance-settings";
import { db, type DbTransaction } from "@/server/db";
import { companyFinanceSettings } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CompanyFinanceSettingsDTO = {
  companyId: string;
  billingBccEmails: string[];
  billingReplyTo: string | null;
  dunningEnabled: boolean;
  dunningDaysBefore: number[];
  dunningDaysAfter: number[];
  autoSendOnBatchBilling: boolean;
  defaultRevenueCategoryId: string | null;
  defaultInterestCategoryId: string | null;
  defaultBankFeeCategoryId: string | null;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function getCompanyFinanceSettings(): Promise<CompanyFinanceSettingsDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-finance-settings:read")) {
    throw new ForbiddenError();
  }

  const [row] = await db
    .select()
    .from(companyFinanceSettings)
    .where(eq(companyFinanceSettings.companyId, ctx.companyId))
    .limit(1);

  if (!row) {
    return {
      companyId: ctx.companyId,
      billingBccEmails: [],
      billingReplyTo: null,
      dunningEnabled: false,
      dunningDaysBefore: [3],
      dunningDaysAfter: [3, 7, 15],
      autoSendOnBatchBilling: false,
      defaultRevenueCategoryId: null,
      defaultInterestCategoryId: null,
      defaultBankFeeCategoryId: null,
    };
  }

  return {
    companyId: row.companyId,
    billingBccEmails: row.billingBccEmails,
    billingReplyTo: row.billingReplyTo,
    dunningEnabled: row.dunningEnabled,
    dunningDaysBefore: row.dunningDaysBefore,
    dunningDaysAfter: row.dunningDaysAfter,
    autoSendOnBatchBilling: row.autoSendOnBatchBilling,
    defaultRevenueCategoryId: row.defaultRevenueCategoryId,
    defaultInterestCategoryId: row.defaultInterestCategoryId,
    defaultBankFeeCategoryId: row.defaultBankFeeCategoryId,
  };
}

export async function upsertCompanyFinanceSettings(
  input: CompanyFinanceSettingsInput,
  tx?: DbTransaction,
): Promise<CompanyFinanceSettingsDTO> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-finance-settings:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .insert(companyFinanceSettings)
    .values({
      companyId: ctx.companyId,
      billingBccEmails: input.billingBccEmails,
      billingReplyTo: input.billingReplyTo,
      dunningEnabled: input.dunningEnabled,
      dunningDaysBefore: input.dunningDaysBefore,
      dunningDaysAfter: input.dunningDaysAfter,
      autoSendOnBatchBilling: input.autoSendOnBatchBilling,
      defaultRevenueCategoryId: input.defaultRevenueCategoryId,
      defaultInterestCategoryId: input.defaultInterestCategoryId,
      defaultBankFeeCategoryId: input.defaultBankFeeCategoryId,
    })
    .onConflictDoUpdate({
      target: companyFinanceSettings.companyId,
      set: {
        billingBccEmails: input.billingBccEmails,
        billingReplyTo: input.billingReplyTo,
        dunningEnabled: input.dunningEnabled,
        dunningDaysBefore: input.dunningDaysBefore,
        dunningDaysAfter: input.dunningDaysAfter,
        autoSendOnBatchBilling: input.autoSendOnBatchBilling,
        defaultRevenueCategoryId: input.defaultRevenueCategoryId,
        defaultInterestCategoryId: input.defaultInterestCategoryId,
        defaultBankFeeCategoryId: input.defaultBankFeeCategoryId,
        updatedAt: new Date(),
      },
    })
    .returning();

  return {
    companyId: updated!.companyId,
    billingBccEmails: updated!.billingBccEmails,
    billingReplyTo: updated!.billingReplyTo,
    dunningEnabled: updated!.dunningEnabled,
    dunningDaysBefore: updated!.dunningDaysBefore,
    dunningDaysAfter: updated!.dunningDaysAfter,
    autoSendOnBatchBilling: updated!.autoSendOnBatchBilling,
    defaultRevenueCategoryId: updated!.defaultRevenueCategoryId,
    defaultInterestCategoryId: updated!.defaultInterestCategoryId,
    defaultBankFeeCategoryId: updated!.defaultBankFeeCategoryId,
  };
}

export async function upsertDefaultCategoryLinksForCompanyInternal(
  companyId: string,
  defaults: {
    defaultRevenueCategoryId: string | null;
    defaultInterestCategoryId: string | null;
    defaultBankFeeCategoryId: string | null;
  },
  tx?: DbTransaction,
): Promise<void> {
  const database = dbOrTx(tx);
  const [existing] = await database
    .select()
    .from(companyFinanceSettings)
    .where(eq(companyFinanceSettings.companyId, companyId))
    .limit(1);

  if (!existing) {
    await database.insert(companyFinanceSettings).values({
      companyId,
      defaultRevenueCategoryId: defaults.defaultRevenueCategoryId,
      defaultInterestCategoryId: defaults.defaultInterestCategoryId,
      defaultBankFeeCategoryId: defaults.defaultBankFeeCategoryId,
    });
    return;
  }

  const nextRevenue = existing.defaultRevenueCategoryId ?? defaults.defaultRevenueCategoryId;
  const nextInterest = existing.defaultInterestCategoryId ?? defaults.defaultInterestCategoryId;
  const nextBankFee = existing.defaultBankFeeCategoryId ?? defaults.defaultBankFeeCategoryId;

  if (
    nextRevenue !== existing.defaultRevenueCategoryId ||
    nextInterest !== existing.defaultInterestCategoryId ||
    nextBankFee !== existing.defaultBankFeeCategoryId
  ) {
    await database
      .update(companyFinanceSettings)
      .set({
        defaultRevenueCategoryId: nextRevenue,
        defaultInterestCategoryId: nextInterest,
        defaultBankFeeCategoryId: nextBankFee,
        updatedAt: new Date(),
      })
      .where(eq(companyFinanceSettings.companyId, companyId));
  }
}

export async function deleteCompanyFinanceSettingsForCompanyInternal(
  companyId: string,
  tx: DbTransaction,
): Promise<void> {
  await tx.delete(companyFinanceSettings).where(eq(companyFinanceSettings.companyId, companyId));
}
