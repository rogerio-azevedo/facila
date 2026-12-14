import "server-only";

import { and, eq, inArray, isNull, lt } from "drizzle-orm";

import { escapeEmailHtml, renderFacilaBrandedEmail, resolvePublicAppBaseUrl } from "@/lib/billing-comms";
import { buildPublicSigningUrl, renderContractInviteEmail } from "@/lib/contract-document-email";
import { formatCurrencyPtBr, formatDateShortPtBr } from "@/lib/contract-variables";
import { CONTRACT_SIGNER_ROLE_LABELS } from "@/schemas/contract-document-signers";
import { getOrCreateCompanyContractSettingsInternal } from "@/server/dal/company-contract-settings";
import { insertContractDocumentCommunicationInternal } from "@/server/dal/contract-document-communications";
import { appendContractDocumentEventInternal } from "@/server/dal/contract-document-events";
import { listSignersByDocumentIdsInternal } from "@/server/dal/contract-document-signers";
import { updateContractDocumentInternal } from "@/server/dal/contract-documents";
import { db } from "@/server/db";
import {
  clients,
  companies,
  contractDocumentCommunications,
  contractDocuments,
  contracts,
} from "@/server/db/schema";
import { getMailTransportStatus, sendTransactionalEmail } from "@/server/email/smtp-sender";

export type ContractsGovernanceKpis = {
  activeContractsCount: number;
  activeMrrAmount: number;
  awaitingSignatureCount: number;
  expiringIn30DaysCount: number;
  expiringManualCount: number;
  readjustmentsDueThisMonthCount: number;
};

function toMonthlyEquivalent(amount: number, cycle: string): number {
  switch (cycle) {
    case "quarterly":
      return amount / 3;
    case "semiannual":
      return amount / 6;
    case "annual":
      return amount / 12;
    case "one_time":
      return 0;
    case "monthly":
    default:
      return amount;
  }
}

export function isContractDueForReadjustmentInMonth(
  contract: {
    status: string;
    readjustmentIndex: string | null;
    readjustmentMonth: number | null;
    lastReadjustedAt: Date | null;
    startDate: Date;
  },
  referenceDate: Date,
): boolean {
  if (contract.status !== "active" || !contract.readjustmentIndex || !contract.readjustmentMonth) {
    return false;
  }
  const currentMonth = referenceDate.getUTCMonth() + 1;
  if (contract.readjustmentMonth !== currentMonth) {
    return false;
  }
  const startAgeDays = (referenceDate.getTime() - contract.startDate.getTime()) / 86_400_000;
  if (startAgeDays < 300) {
    return false;
  }
  if (contract.lastReadjustedAt) {
    const daysSinceLast = (referenceDate.getTime() - contract.lastReadjustedAt.getTime()) / 86_400_000;
    if (daysSinceLast < 300) return false;
  }
  return true;
}

export function diffCalendarDaysUtc(targetDate: Date, baseDate: Date): number {
  const t = Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate());
  const b = Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate());
  return Math.round((t - b) / 86_400_000);
}

/**
 * Calcula KPIs de governança contratual para o painel no topo de `/contracts`.
 */
export async function getContractsGovernanceKpis(companyId: string): Promise<ContractsGovernanceKpis> {
  const now = new Date();

  const [activeContracts, awaitingDocs] = await Promise.all([
    db
      .select({
        amount: contracts.amount,
        billingCycle: contracts.billingCycle,
        status: contracts.status,
        startDate: contracts.startDate,
        endDate: contracts.endDate,
        autoRenew: contracts.autoRenew,
        readjustmentIndex: contracts.readjustmentIndex,
        readjustmentMonth: contracts.readjustmentMonth,
        lastReadjustedAt: contracts.lastReadjustedAt,
      })
      .from(contracts)
      .where(
        and(
          eq(contracts.companyId, companyId),
          eq(contracts.status, "active"),
          isNull(contracts.archivedAt),
        ),
      ),
    db
      .select({ id: contractDocuments.id })
      .from(contractDocuments)
      .where(
        and(
          eq(contractDocuments.companyId, companyId),
          inArray(contractDocuments.status, ["pending_signature", "partially_signed"]),
          isNull(contractDocuments.archivedAt),
        ),
      ),
  ]);

  let activeMrrAmount = 0;
  let expiringIn30DaysCount = 0;
  let expiringManualCount = 0;
  let readjustmentsDueThisMonthCount = 0;

  for (const c of activeContracts) {
    activeMrrAmount += toMonthlyEquivalent(Number(c.amount || 0), c.billingCycle);

    if (c.endDate) {
      const daysUntilEnd = diffCalendarDaysUtc(c.endDate, now);
      if (daysUntilEnd >= 0 && daysUntilEnd <= 30) {
        expiringIn30DaysCount += 1;
        if (!c.autoRenew) expiringManualCount += 1;
      }
    }

    if (isContractDueForReadjustmentInMonth(c, now)) {
      readjustmentsDueThisMonthCount += 1;
    }
  }

  return {
    activeContractsCount: activeContracts.length,
    activeMrrAmount: Number(activeMrrAmount.toFixed(2)),
    awaitingSignatureCount: awaitingDocs.length,
    expiringIn30DaysCount,
    expiringManualCount,
    readjustmentsDueThisMonthCount,
  };
}

export type ContractsLifecycleCronSummary = {
  expiredDocuments: number;
  signatureRemindersSent: number;
  governanceDigestsSent: number;
  companiesEvaluated: number;
};

/**
 * Rotina diária de governança contratual (executada por `/api/cron/contracts-lifecycle`):
 * 1. Expira envelopes vencidos (`expiresAt < now`) registrando no Hash Chain.
 * 2. Envia lembretes automáticos de assinatura pendente conforme `signatureReminderDays` (deduplicado).
 * 3. Envia resumo diário consolidado à empresa quando houver contratos atingindo os marcos
 *    de vencimento (`expiryAlertDays`, ex.: 60/30/15 dias) ou reajuste anual pendente no mês.
 */
export async function runContractsLifecycleCron(
  referenceDate: Date = new Date(),
): Promise<ContractsLifecycleCronSummary> {
  let expiredDocuments = 0;
  let signatureRemindersSent = 0;
  let governanceDigestsSent = 0;

  // 1. Expirar envelopes vencidos
  const expiredCandidates = await db
    .select()
    .from(contractDocuments)
    .where(
      and(
        inArray(contractDocuments.status, ["pending_signature", "partially_signed"]),
        lt(contractDocuments.expiresAt, referenceDate),
        isNull(contractDocuments.archivedAt),
      ),
    );

  for (const doc of expiredCandidates) {
    await db.transaction(async (tx) => {
      await updateContractDocumentInternal(
        doc.companyId,
        doc.id,
        { status: "expired" },
        tx,
      );
      await appendContractDocumentEventInternal(
        doc.companyId,
        {
          documentId: doc.id,
          eventType: "expired",
          actorType: "system",
          actorLabel: "Fácila Cron",
          summary: `Envelope ${doc.code} marcado automaticamente como expirado após o prazo limite.`,
        },
        tx,
      );
    });
    expiredDocuments += 1;
  }

  const transport = getMailTransportStatus();
  const allCompanies = await db.select().from(companies);
  const baseUrl = resolvePublicAppBaseUrl();
  const isReadjustmentDigestDay =
    referenceDate.getUTCDate() === 1 || referenceDate.getUTCDate() === 5;

  for (const company of allCompanies) {
    const settings = await getOrCreateCompanyContractSettingsInternal(company.id);

    // 2. Lembretes automáticos de assinatura pendente
    if (transport.configured && settings.signatureReminderDays.length > 0) {
      const waitingDocs = await db
        .select()
        .from(contractDocuments)
        .where(
          and(
            eq(contractDocuments.companyId, company.id),
            inArray(contractDocuments.status, ["pending_signature", "partially_signed"]),
            isNull(contractDocuments.archivedAt),
          ),
        );

      if (waitingDocs.length > 0) {
        const docIds = waitingDocs.map((d) => d.id);
        const [allSigners, recentComms] = await Promise.all([
          listSignersByDocumentIdsInternal(company.id, docIds),
          db
            .select()
            .from(contractDocumentCommunications)
            .where(
              and(
                eq(contractDocumentCommunications.companyId, company.id),
                inArray(contractDocumentCommunications.documentId, docIds),
                eq(contractDocumentCommunications.kind, "reminder"),
                eq(contractDocumentCommunications.status, "sent"),
              ),
            ),
        ]);

        const signersByDoc = new Map<string, typeof allSigners>();
        for (const s of allSigners) {
          const arr = signersByDoc.get(s.documentId) ?? [];
          arr.push(s);
          signersByDoc.set(s.documentId, arr);
        }

        const remindersCountBySigner = new Map<string, number>();
        for (const comm of recentComms) {
          if (!comm.signerId) continue;
          remindersCountBySigner.set(
            comm.signerId,
            (remindersCountBySigner.get(comm.signerId) ?? 0) + 1,
          );
        }

        for (const doc of waitingDocs) {
          if (!doc.sentAt) continue;
          const daysSinceSent = diffCalendarDaysUtc(referenceDate, doc.sentAt);
          const milestoneIdx = settings.signatureReminderDays.indexOf(daysSinceSent);
          if (milestoneIdx === -1) continue;

          const docSigners = signersByDoc.get(doc.id) ?? [];
          for (const signer of docSigners) {
            if (signer.status !== "invited" && signer.status !== "viewed") continue;
            const sentSoFar = remindersCountBySigner.get(signer.id) ?? 0;
            if (sentSoFar > milestoneIdx) continue;

            const signingUrl = buildPublicSigningUrl(signer.publicToken, baseUrl);
            const rendered = renderContractInviteEmail({
              company,
              signerName: signer.name,
              roleLabel: signer.roleLabel || CONTRACT_SIGNER_ROLE_LABELS[signer.role],
              documentCode: doc.code,
              documentTitle: doc.title,
              signingUrl,
              expiresAt: doc.expiresAt,
              isReminder: true,
            });

            try {
              const res = await sendTransactionalEmail({
                to: signer.email,
                replyTo: company.email?.trim() || undefined,
                subject: rendered.subject,
                html: rendered.html,
                text: rendered.text,
              });
              await insertContractDocumentCommunicationInternal(company.id, {
                documentId: doc.id,
                signerId: signer.id,
                channel: "email",
                kind: "reminder",
                recipient: signer.email,
                subject: rendered.subject,
                status: "sent",
                providerMessageId: res.messageId ?? null,
              });
              await appendContractDocumentEventInternal(company.id, {
                documentId: doc.id,
                signerId: signer.id,
                eventType: "reminder_sent",
                actorType: "system",
                actorLabel: "Fácila Cron",
                summary: `Lembrete automático de assinatura (${daysSinceSent} dias) enviado para ${signer.name}.`,
              });
              signatureRemindersSent += 1;
            } catch {
              // best-effort
            }
          }
        }
      }
    }

    // 3. Resumo de vencimentos (60/30/15d) e reajustes pendentes no mês
    const digestRecipient = settings.legalRepEmail?.trim() || company.email?.trim();
    if (!transport.configured || !digestRecipient) continue;

    const activeContracts = await db
      .select({
        id: contracts.id,
        clientId: contracts.clientId,
        name: contracts.name,
        amount: contracts.amount,
        status: contracts.status,
        startDate: contracts.startDate,
        endDate: contracts.endDate,
        autoRenew: contracts.autoRenew,
        readjustmentIndex: contracts.readjustmentIndex,
        readjustmentMonth: contracts.readjustmentMonth,
        lastReadjustedAt: contracts.lastReadjustedAt,
      })
      .from(contracts)
      .where(
        and(
          eq(contracts.companyId, company.id),
          eq(contracts.status, "active"),
          isNull(contracts.archivedAt),
        ),
      );

    if (activeContracts.length === 0) continue;

    const expiringAlerts: Array<{
      id: string;
      name: string;
      clientId: string;
      daysLeft: number;
      endDate: Date;
      autoRenew: boolean;
      amount: string;
    }> = [];

    const readjustmentAlerts: Array<{
      id: string;
      name: string;
      clientId: string;
      index: string;
      amount: string;
    }> = [];

    for (const c of activeContracts) {
      if (c.endDate) {
        const daysLeft = diffCalendarDaysUtc(c.endDate, referenceDate);
        if (settings.expiryAlertDays.includes(daysLeft)) {
          expiringAlerts.push({
            id: c.id,
            name: c.name,
            clientId: c.clientId,
            daysLeft,
            endDate: c.endDate,
            autoRenew: c.autoRenew,
            amount: c.amount,
          });
        }
      }
      if (isReadjustmentDigestDay && isContractDueForReadjustmentInMonth(c, referenceDate)) {
        readjustmentAlerts.push({
          id: c.id,
          name: c.name,
          clientId: c.clientId,
          index: c.readjustmentIndex ?? "IPCA",
          amount: c.amount,
        });
      }
    }

    if (expiringAlerts.length === 0 && readjustmentAlerts.length === 0) continue;

    const clientIds = [
      ...new Set([
        ...expiringAlerts.map((a) => a.clientId),
        ...readjustmentAlerts.map((a) => a.clientId),
      ]),
    ];
    const clientRows = await db
      .select({ id: clients.id, name: clients.name })
      .from(clients)
      .where(and(eq(clients.companyId, company.id), inArray(clients.id, clientIds)));
    const clientById = new Map(clientRows.map((cl) => [cl.id, cl.name] as const));

    const sectionsHtml: string[] = [];
    if (expiringAlerts.length > 0) {
      const itemsHtml = expiringAlerts
        .map(
          (a) =>
            `<li style="margin:0 0 8px;"><strong>${escapeEmailHtml(a.name)}</strong> (${escapeEmailHtml(clientById.get(a.clientId) ?? "Cliente")}) — vence em <strong>${a.daysLeft} dia(s)</strong> (${formatDateShortPtBr(a.endDate)}) · ${formatCurrencyPtBr(a.amount)} · <em>${a.autoRenew ? "Renovação automática ativa" : "Ação manual necessária"}</em> — <a href="${baseUrl}/contracts/${a.id}">Abrir</a></li>`,
        )
        .join("");
      sectionsHtml.push(
        `<h3 style="margin:0 0 8px;color:#003366;">Contratos próximos do vencimento (${expiringAlerts.length})</h3><ul style="padding-left:18px;margin:0 0 18px;">${itemsHtml}</ul>`,
      );
    }

    if (readjustmentAlerts.length > 0) {
      const itemsHtml = readjustmentAlerts
        .map(
          (r) =>
            `<li style="margin:0 0 8px;"><strong>${escapeEmailHtml(r.name)}</strong> (${escapeEmailHtml(clientById.get(r.clientId) ?? "Cliente")}) — índice <strong>${escapeEmailHtml(r.index)}</strong> · valor atual ${formatCurrencyPtBr(r.amount)} — <a href="${baseUrl}/contracts/${r.id}">Aplicar reajuste e gerar aditivo</a></li>`,
        )
        .join("");
      sectionsHtml.push(
        `<h3 style="margin:0 0 8px;color:#003366;">Reajustes contratuais previstos para este mês (${readjustmentAlerts.length})</h3><ul style="padding-left:18px;margin:0 0 18px;">${itemsHtml}</ul>`,
      );
    }

    const html = renderFacilaBrandedEmail({
      companyName: company.name,
      companyLegalName: company.legalName,
      companyDocument: company.document,
      companyEmail: company.email,
      companyPhone: company.phone,
      companyLogoUrl: company.logoUrl,
      preheader: `Alertas de governança contratual — ${company.name}`,
      bodyHtml: `
        <p style="margin:0 0 14px;">Resumo diário de governança contratual da <strong>${escapeEmailHtml(company.name)}</strong>:</p>
        ${sectionsHtml.join("")}
        <p style="margin:0;"><a href="${baseUrl}/contracts" style="display:inline-block;padding:10px 18px;background-color:#1976D2;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">Abrir Gestão de Contratos</a></p>
      `,
    });

    try {
      await sendTransactionalEmail({
        to: digestRecipient,
        subject: `Alertas de Contratos (${expiringAlerts.length} vencimento(s) · ${readjustmentAlerts.length} reajuste(s)) — ${company.name}`,
        html,
        text: `Alertas de Contratos — ${company.name}: ${expiringAlerts.length} vencimento(s) e ${readjustmentAlerts.length} reajuste(s) pendente(s). Acesse ${baseUrl}/contracts`,
      });
      governanceDigestsSent += 1;
    } catch {
      // best-effort
    }
  }

  return {
    expiredDocuments,
    signatureRemindersSent,
    governanceDigestsSent,
    companiesEvaluated: allCompanies.length,
  };
}
