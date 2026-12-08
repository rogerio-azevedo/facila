"use server";

import {
  listBankWebhookEvents,
  type BankWebhookEventDTO,
} from "@/server/dal/bank-webhook-events";

export async function listBankWebhookEventsAction(
  bankAccountId: string,
): Promise<{ events: BankWebhookEventDTO[] }> {
  const events = await listBankWebhookEvents(bankAccountId, 30);
  return { events };
}
