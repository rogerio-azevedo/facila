"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import {
  logWhatsappCommunicationSchema,
  sendBillingEmailSchema,
} from "@/schemas/billing-communications";
import {
  preparePublicShareDataForReceivable,
  sendBillingEmailForReceivable,
} from "@/server/billing/dispatch";
import { runDunningForCompany } from "@/server/billing/dunning";
import { insertBillingCommunicationForCompany } from "@/server/dal/billing-communications";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import { accountsReceivable } from "@/server/db/schema";
import { verifySmtpConnection } from "@/server/email/smtp-sender";
import { can } from "@/server/policies";

export async function sendBillingEmailAction(input: unknown): Promise<{
  success: boolean;
  message?: string;
  recipients?: string[];
  publicUrl?: string;
  attachmentsCount?: number;
}> {
  const parsed = sendBillingEmailSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Dados inválidos para envio de cobrança.",
    };
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "billing-communications:manage")) {
    throw new ForbiddenError();
  }

  const result = await sendBillingEmailForReceivable({
    companyId: ctx.companyId,
    accountReceivableId: parsed.data.accountReceivableId,
    kind: parsed.data.kind,
    sentByUserId: ctx.userId,
  });

  revalidatePath("/accounts-receivable");
  revalidatePath(`/accounts-receivable/${parsed.data.accountReceivableId}`);
  revalidatePath("/billing");

  if (!result.sent) {
    return {
      success: false,
      message: result.reason ?? "Falha ao enviar e-mail de cobrança.",
      recipients: result.recipients,
      publicUrl: result.publicUrl,
    };
  }

  return {
    success: true,
    message: `E-mail enviado para ${result.recipients?.join(", ")}${result.attachmentsCount ? ` (${result.attachmentsCount} anexo(s))` : ""}.`,
    recipients: result.recipients,
    publicUrl: result.publicUrl,
    attachmentsCount: result.attachmentsCount,
  };
}

export async function ensurePublicPaymentLinkAction(accountReceivableId: string): Promise<{
  success: boolean;
  publicUrl?: string;
  whatsappUrl?: string;
  recipientLabel?: string;
  error?: string;
}> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "billing-communications:manage")) {
    throw new ForbiddenError();
  }

  const res = await preparePublicShareDataForReceivable({
    companyId: ctx.companyId,
    accountReceivableId,
  });

  if (!res.ok) {
    return { success: false, error: res.error };
  }

  revalidatePath(`/accounts-receivable/${accountReceivableId}`);
  return {
    success: true,
    publicUrl: res.publicUrl,
    whatsappUrl: res.whatsappUrl,
    recipientLabel: res.recipientLabel,
  };
}

export async function logWhatsappCommunicationAction(
  input: unknown,
): Promise<{ success: boolean; error?: string }> {
  const parsed = logWhatsappCommunicationSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos." };
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "billing-communications:manage")) {
    throw new ForbiddenError();
  }

  await db.transaction(async (tx) => {
    await insertBillingCommunicationForCompany(
      {
        companyId: ctx.companyId,
        accountReceivableId: parsed.data.accountReceivableId,
        channel: "whatsapp",
        kind: parsed.data.kind,
        recipient: parsed.data.recipient,
        subject: "Envio de cobrança via WhatsApp",
        status: "sent",
        sentByUserId: ctx.userId,
      },
      tx,
    );

    await tx
      .update(accountsReceivable)
      .set({
        billingDocumentsSentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(accountsReceivable.companyId, ctx.companyId),
          eq(accountsReceivable.id, parsed.data.accountReceivableId),
        ),
      );
  });

  revalidatePath(`/accounts-receivable/${parsed.data.accountReceivableId}`);
  return { success: true };
}

export async function testSmtpConnectionAction(): Promise<{
  success: boolean;
  message: string;
}> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-finance-settings:manage")) {
    throw new ForbiddenError();
  }

  const res = await verifySmtpConnection();
  return { success: res.ok, message: res.message };
}

export async function runCompanyDunningNowAction(): Promise<{
  success: boolean;
  message: string;
}> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "company-finance-settings:manage")) {
    throw new ForbiddenError();
  }

  const summary = await runDunningForCompany(ctx.companyId, {
    sentByUserId: ctx.userId,
  });

  revalidatePath("/accounts-receivable");
  revalidatePath("/finance/settings");

  if (summary.skipped) {
    return {
      success: false,
      message:
        "A régua automática de cobrança está desativada. Marque e salve a opção antes de disparar.",
    };
  }

  if (summary.eligible === 0) {
    return {
      success: true,
      message: `Régua executada (${summary.checked} título(s) analisado(s)): nenhum título se enquadra nos dias configurados para hoje.`,
    };
  }

  const parts = [
    `${summary.sent} e-mail(s) enviado(s)`,
    summary.alreadySentToday > 0
      ? `${summary.alreadySentToday} já enviado(s) hoje`
      : null,
    summary.failed > 0 ? `${summary.failed} falha(s)` : null,
  ].filter(Boolean);

  return {
    success: summary.failed === 0,
    message: `Régua executada: ${parts.join(" · ")}.${summary.errors[0] ? ` (${summary.errors[0]})` : ""}`,
  };
}
