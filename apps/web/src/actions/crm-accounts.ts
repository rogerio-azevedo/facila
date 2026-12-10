"use server";

import { revalidatePath } from "next/cache";

import { crmAccountSchema, normalizeOptionalAccountDocument } from "@/schemas/crm-accounts";
import { crmLocationSchema } from "@/schemas/crm-locations";
import { crmOpportunitySchema } from "@/schemas/crm-opportunities";
import { auth } from "@/server/auth";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import { resolvePendingClientRegistrationService } from "@/server/crm/win-opportunity-service";
import { getClientByIdInternal } from "@/server/dal/clients";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  createCrmAccountInternal,
  findCrmAccountByClientIdInternal,
  findCrmAccountByDocumentInternal,
  getCrmAccountByIdInternal,
  updateCrmAccountInternal,
} from "@/server/dal/crm-accounts";
import { createCrmActivityInternal } from "@/server/dal/crm-activities";
import { createCrmContactInternal } from "@/server/dal/crm-contacts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import { upsertPrimaryCrmLocationInternal } from "@/server/dal/crm-locations";
import { createCrmOpportunityInternal } from "@/server/dal/crm-opportunities";
import { db } from "@/server/db";
import { can } from "@/server/policies";

/**
 * Cadastro ultrarrápido de Lead / Oportunidade (10 segundos):
 * aceita apenas nome + dados opcionais, e cria ficha comercial + contato opcional +
 * local de visita opcional + oportunidade inicial + próxima atividade opcional na mesma transação.
 */
export async function createLeadWithOpportunityAction(input: {
  account: unknown;
  opportunity?: unknown;
  contactName?: string | null;
  contactRole?: string | null;
  location?: unknown;
  existingClientId?: string | null;
  nextActionTitle?: string | null;
  nextActionDueAt?: string | null;
}): Promise<
  | { success: true; accountId: string; opportunityId: string; duplicateWarning?: string }
  | { success: false; error: string }
> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own") && !can(ctx, "crm:refer-lead")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);
  const session = await auth();
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;

  const accountParsed = crmAccountSchema.safeParse(input.account);
  if (!accountParsed.success) {
    return {
      success: false,
      error: accountParsed.error.issues[0]?.message ?? "Revise os dados do prospect.",
    };
  }

  const { normalizedDocument, inferredPersonType } = normalizeOptionalAccountDocument(
    accountParsed.data.document,
  );

  // Validação de oportunidade separada (sem super-schema)
  const rawOpp =
    input.opportunity && typeof input.opportunity === "object"
      ? (input.opportunity as Record<string, unknown>)
      : {};

  const defaultPipeline = bundle.pipelines.find((p) => p.isDefault) ?? bundle.pipelines[0]!;
  const pipelineId =
    typeof rawOpp.pipelineId === "string" && rawOpp.pipelineId
      ? rawOpp.pipelineId
      : defaultPipeline.id;
  const openStages = bundle.stages
    .filter((s) => s.pipelineId === pipelineId && s.kind === "open")
    .sort((a, b) => a.position - b.position);
  const firstStage = openStages[0];
  if (!firstStage) {
    return { success: false, error: "Nenhuma etapa aberta encontrada neste funil." };
  }

  const stageId =
    typeof rawOpp.stageId === "string" && openStages.some((s) => s.id === rawOpp.stageId)
      ? rawOpp.stageId
      : firstStage.id;

  const defaultOwnerId =
    ctx.role === "technician"
      ? null
      : can(ctx, "crm:manage-team")
        ? accountParsed.data.ownerUserId !== undefined
          ? accountParsed.data.ownerUserId
          : ctx.userId
        : ctx.userId;

  const result = await db.transaction(async (tx) => {
    let accountId: string;
    let duplicateWarning: string | undefined;

    // Se veio de um cliente ERP existente, reaproveita ou cria a ficha vinculada 1:1
    if (input.existingClientId) {
      if (!can(ctx, "clients:read")) {
        throw new ForbiddenError();
      }
      const client = await getClientByIdInternal(ctx.companyId, input.existingClientId, tx);
      if (!client) {
        throw new Error("Cliente informado não encontrado.");
      }
      const existingByClient = await findCrmAccountByClientIdInternal(
        ctx.companyId,
        client.id,
        tx,
      );
      if (existingByClient) {
        accountId = existingByClient.id;
      } else {
        const createdAcc = await createCrmAccountInternal(
          ctx.companyId,
          {
            ownerUserId: defaultOwnerId,
            clientId: client.id,
            name: client.name,
            tradeName: client.tradeName,
            personType: client.personType,
            normalizedDocument: client.document,
            origin: accountParsed.data.origin || "existing_base",
            segment: accountParsed.data.segment ?? null,
            phone: client.phone ?? accountParsed.data.phone ?? null,
            email: client.email ?? accountParsed.data.email ?? null,
            notes: accountParsed.data.notes ?? null,
          },
          tx,
        );
        accountId = createdAcc.id;
      }
    } else {
      const existingByDoc = normalizedDocument
        ? await findCrmAccountByDocumentInternal(ctx.companyId, normalizedDocument, tx)
        : null;

      if (existingByDoc) {
        accountId = existingByDoc.id;
        duplicateWarning =
          "Já existia uma ficha comercial com este CPF/CNPJ; a nova oportunidade foi vinculada a ela.";
      } else {
        const createdAcc = await createCrmAccountInternal(
          ctx.companyId,
          {
            ownerUserId: defaultOwnerId,
            name: accountParsed.data.name,
            tradeName: accountParsed.data.tradeName ?? null,
            personType: accountParsed.data.personType ?? inferredPersonType,
            normalizedDocument,
            origin:
              ctx.role === "technician"
                ? "field_referral"
                : accountParsed.data.origin || "manual",
            segment: accountParsed.data.segment ?? null,
            phone: accountParsed.data.phone ?? null,
            email: accountParsed.data.email || null,
            website: accountParsed.data.website ?? null,
            notes: accountParsed.data.notes ?? null,
          },
          tx,
        );
        accountId = createdAcc.id;
      }
    }

    // Contato principal opcional
    if (input.contactName?.trim()) {
      await createCrmContactInternal(
        ctx.companyId,
        {
          accountId,
          name: input.contactName.trim(),
          roleTitle: input.contactRole?.trim() || null,
          phone: accountParsed.data.phone ?? null,
          email: accountParsed.data.email || null,
          isPrimary: true,
          notes: null,
        },
        tx,
      );
    }

    // Endereço de visita opcional
    if (input.location && typeof input.location === "object") {
      const locParsed = crmLocationSchema.safeParse({
        ...(input.location as Record<string, unknown>),
        accountId,
      });
      if (
        locParsed.success &&
        (locParsed.data.street ||
          locParsed.data.city ||
          (locParsed.data.latitude !== null && locParsed.data.latitude !== undefined))
      ) {
        await upsertPrimaryCrmLocationInternal(ctx.companyId, locParsed.data, tx);
      }
    }

    // Oportunidade vinculada
    const oppParsed = crmOpportunitySchema.safeParse({
      ...rawOpp,
      accountId,
      pipelineId,
      stageId,
      title:
        typeof rawOpp.title === "string" && rawOpp.title.trim().length >= 2
          ? rawOpp.title
          : `Oportunidade — ${accountParsed.data.tradeName || accountParsed.data.name}`,
      ownerUserId: defaultOwnerId,
      origin:
        ctx.role === "technician"
          ? "field_referral"
          : (rawOpp.origin as string | undefined) || accountParsed.data.origin || "manual",
      isInboxLead: ctx.role === "technician" ? true : Boolean(rawOpp.isInboxLead),
    });

    if (!oppParsed.success) {
      throw new Error(oppParsed.error.issues[0]?.message ?? "Dados da negociação inválidos.");
    }

    const expectedCloseDate = oppParsed.data.expectedCloseDate?.trim()
      ? new Date(`${oppParsed.data.expectedCloseDate}T12:00:00Z`)
      : null;

    const createdOpp = await createCrmOpportunityInternal(
      ctx.companyId,
      {
        pipelineId,
        stageId,
        accountId,
        ownerUserId: oppParsed.data.ownerUserId ?? defaultOwnerId,
        title: oppParsed.data.title,
        saleType: oppParsed.data.saleType,
        isInboxLead: oppParsed.data.isInboxLead,
        estimatedOneTimeAmount:
          oppParsed.data.estimatedOneTimeAmount !== null &&
          oppParsed.data.estimatedOneTimeAmount !== undefined
            ? oppParsed.data.estimatedOneTimeAmount.toFixed(2)
            : null,
        estimatedMrrAmount:
          oppParsed.data.estimatedMrrAmount !== null &&
          oppParsed.data.estimatedMrrAmount !== undefined
            ? oppParsed.data.estimatedMrrAmount.toFixed(2)
            : null,
        expectedCloseDate,
        origin: oppParsed.data.origin,
        notes: oppParsed.data.notes ?? null,
        createdByUserId: ctx.userId,
      },
      tx,
    );

    if (input.nextActionTitle?.trim()) {
      const dueAt = input.nextActionDueAt ? new Date(input.nextActionDueAt) : new Date(Date.now() + 24 * 60 * 60 * 1000);
      await createCrmActivityInternal(
        ctx.companyId,
        {
          accountId,
          opportunityId: createdOpp.id,
          ownerUserId: createdOpp.ownerUserId,
          type: "task",
          status: "pending",
          title: input.nextActionTitle.trim(),
          dueAt: Number.isNaN(dueAt.getTime()) ? null : dueAt,
          createdByUserId: ctx.userId,
        },
        tx,
      );
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId,
        opportunityId: createdOpp.id,
        actorUserId: ctx.userId,
        actorLabel,
        eventType: ctx.role === "technician" ? "field_lead_referred" : "opportunity_created",
        summary:
          ctx.role === "technician"
            ? `Lead indicado pelo técnico em campo: "${createdOpp.title}".`
            : `Negociação "${createdOpp.title}" criada na etapa "${firstStage.name}".`,
        metadata: { stageId, pipelineId, origin: createdOpp.origin },
      },
      tx,
    );

    return { accountId, opportunityId: createdOpp.id, duplicateWarning };
  });

  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${result.accountId}`);
  return { success: true, ...result };
}

export async function updateCrmAccountAction(
  accountId: string,
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:manage-own")) {
    throw new ForbiddenError();
  }
  await assertCrmEnabledForCompany(ctx.companyId);

  const parsed = crmAccountSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const existing = await getCrmAccountByIdInternal(ctx.companyId, accountId);
  if (!existing) return { success: false, error: "Ficha comercial não encontrada." };

  if (!canActorAccessCrmOwner(ctx, existing.ownerUserId)) {
    return { success: false, error: "Você não tem permissão para editar esta ficha." };
  }

  const { normalizedDocument, inferredPersonType } = normalizeOptionalAccountDocument(
    parsed.data.document,
  );

  if (normalizedDocument && normalizedDocument !== existing.normalizedDocument) {
    const duplicate = await findCrmAccountByDocumentInternal(ctx.companyId, normalizedDocument);
    if (duplicate && duplicate.id !== accountId) {
      return {
        success: false,
        error: `Já existe outra ficha comercial (${duplicate.name}) com este CPF/CNPJ.`,
      };
    }
  }

  await updateCrmAccountInternal(ctx.companyId, accountId, {
    name: parsed.data.name,
    tradeName: parsed.data.tradeName ?? null,
    personType: parsed.data.personType ?? inferredPersonType ?? existing.personType,
    normalizedDocument,
    origin: parsed.data.origin,
    segment: parsed.data.segment ?? null,
    phone: parsed.data.phone ?? null,
    email: parsed.data.email || null,
    website: parsed.data.website ?? null,
    notes: parsed.data.notes ?? null,
    ...(can(ctx, "crm:manage-team") && parsed.data.ownerUserId !== undefined
      ? { ownerUserId: parsed.data.ownerUserId }
      : {}),
  });

  revalidatePath("/crm");
  revalidatePath(`/crm/accounts/${accountId}`);
  return { success: true };
}

export async function resolvePendingClientRegistrationAction(input: {
  accountId: string;
  document: string;
  personType?: "individual" | "organization" | null;
  legalName?: string | null;
  tradeName?: string | null;
  email?: string | null;
  phone?: string | null;
}) {
  const ctx = await requireCompanyContext();
  const session = await auth();
  const res = await resolvePendingClientRegistrationService(
    ctx,
    input,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath("/crm");
    revalidatePath(`/crm/accounts/${input.accountId}`);
    revalidatePath("/clients");
  }
  return res;
}
