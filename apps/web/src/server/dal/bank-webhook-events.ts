import "server-only";

import { and, desc, eq } from "drizzle-orm";

import type { BankWebhookEventStatus } from "@/schemas/bank-webhook-events";
import { db } from "@/server/db";
import { bankWebhookEvents } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type BankWebhookEventDTO = {
  id: string;
  bankAccountId: string;
  provider: string;
  externalEventId: string | null;
  status: BankWebhookEventStatus;
  resultDetail: string | null;
  errorMessage: string | null;
  processedAt: Date | null;
  createdAt: Date;
};

export async function listBankWebhookEvents(
  bankAccountId: string,
  limit = 30,
): Promise<BankWebhookEventDTO[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "bank-webhook-events:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      id: bankWebhookEvents.id,
      bankAccountId: bankWebhookEvents.bankAccountId,
      provider: bankWebhookEvents.provider,
      externalEventId: bankWebhookEvents.externalEventId,
      status: bankWebhookEvents.status,
      resultDetail: bankWebhookEvents.resultDetail,
      errorMessage: bankWebhookEvents.errorMessage,
      processedAt: bankWebhookEvents.processedAt,
      createdAt: bankWebhookEvents.createdAt,
    })
    .from(bankWebhookEvents)
    .where(
      and(
        eq(bankWebhookEvents.companyId, ctx.companyId),
        eq(bankWebhookEvents.bankAccountId, bankAccountId),
      ),
    )
    .orderBy(desc(bankWebhookEvents.createdAt))
    .limit(limit);

  return rows as BankWebhookEventDTO[];
}

export async function createBankWebhookEventForCompany(params: {
  companyId: string;
  bankAccountId: string;
  provider?: string;
  externalEventId?: string | null;
  payload: unknown;
}): Promise<{ id: string }> {
  const [row] = await db
    .insert(bankWebhookEvents)
    .values({
      companyId: params.companyId,
      bankAccountId: params.bankAccountId,
      provider: params.provider ?? "inter",
      externalEventId: params.externalEventId ?? null,
      payload: params.payload ?? {},
      status: "received",
    })
    .returning({ id: bankWebhookEvents.id });

  return row!;
}

export async function updateBankWebhookEventForCompany(
  id: string,
  data: {
    status: BankWebhookEventStatus;
    resultDetail?: string | null;
    errorMessage?: string | null;
  },
): Promise<void> {
  await db
    .update(bankWebhookEvents)
    .set({
      status: data.status,
      resultDetail: data.resultDetail ?? null,
      errorMessage: data.errorMessage ?? null,
      processedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(bankWebhookEvents.id, id));
}
