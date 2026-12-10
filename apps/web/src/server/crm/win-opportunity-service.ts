import "server-only";

import { digitsOnly, isValidCnpj, isValidCpf } from "@/lib/validate-document";
import type { CrmWinOpportunityInput } from "@/schemas/crm-opportunities";
import { assertCrmEnabledForCompany } from "@/server/crm/bootstrap";
import { canActorAccessCrmOwner } from "@/server/crm/opportunity-scope";
import {
  createClientFromCrmInternal,
  findClientByDocumentInternal,
  getClientByIdInternal,
  isDuplicateClientDocumentError,
} from "@/server/dal/clients";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import {
  getCrmAccountByIdInternal,
  updateCrmAccountInternal,
} from "@/server/dal/crm-accounts";
import { appendCrmEventInternal } from "@/server/dal/crm-events";
import {
  findCrmOpportunityByWinIdempotencyKeyInternal,
  getCrmOpportunityByIdInternal,
  markPendingRegistrationsLinkedForAccountInternal,
  updateCrmOpportunityVersionedInternal,
} from "@/server/dal/crm-opportunities";
import { listCrmPipelineStagesInternal } from "@/server/dal/crm-pipeline-stages";
import { db } from "@/server/db";
import { can } from "@/server/policies";

export type WinOpportunityServiceResult =
  | {
      success: true;
      idempotentReplay: boolean;
      opportunityId: string;
      conversionStatus: "linked" | "pending_registration";
      clientId: string | null;
      clientCreated: boolean;
      pendingReason: string | null;
      version: number;
    }
  | {
      success: false;
      error: string;
      code:
        | "not_found"
        | "forbidden"
        | "version_conflict"
        | "idempotency_conflict"
        | "invalid_document"
        | "stage_missing";
    };

function resolveValidatedDocument(
  rawDoc: string | null | undefined,
  explicitPersonType?: "individual" | "organization" | null,
):
  | { ok: true; document: string | null; personType: "individual" | "organization" | null }
  | { ok: false; error: string } {
  const cleaned = rawDoc?.trim();
  if (!cleaned) {
    return { ok: true, document: null, personType: explicitPersonType ?? null };
  }
  const digits = digitsOnly(cleaned);
  if (digits.length === 11) {
    if (!isValidCpf(digits)) return { ok: false, error: "CPF informado é inválido." };
    return { ok: true, document: digits, personType: "individual" };
  }
  if (digits.length === 14) {
    if (!isValidCnpj(digits)) return { ok: false, error: "CNPJ informado é inválido." };
    return { ok: true, document: digits, personType: "organization" };
  }
  return {
    ok: false,
    error: "Documento deve conter 11 dígitos (CPF) ou 14 dígitos (CNPJ) válidos.",
  };
}

/**
 * Fechamento transacional e idempotente de oportunidade (Venda Ganha).
 * Regras absolutas:
 * 1. Separa Venda Ganha ≠ Cadastro Fiscal Pronto ≠ Faturamento Efetivado.
 * 2. Jamais emite nota, baixa estoque, cria recebível, ativa contrato ou habilita lote.
 * 3. Ao criar cliente novo no ERP, força explicitamente `batchBillingEnabled: false`.
 * 4. Cliente arquivado nunca é reativado silenciosamente — vai para revisão explícita.
 */
export async function winOpportunityService(
  ctx: CompanyContext,
  input: CrmWinOpportunityInput,
  actorLabel?: string | null,
): Promise<WinOpportunityServiceResult> {
  if (!can(ctx, "crm:win-opportunity")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);

  const docCheck = resolveValidatedDocument(input.document, input.personType);
  if (!docCheck.ok) {
    return { success: false, error: docCheck.error, code: "invalid_document" };
  }

  return db.transaction(async (tx) => {
    // 1. Checagem de idempotência
    const existingByKey = await findCrmOpportunityByWinIdempotencyKeyInternal(
      ctx.companyId,
      input.idempotencyKey,
      tx,
    );
    if (existingByKey) {
      if (existingByKey.id !== input.opportunityId) {
        return {
          success: false,
          error: "Chave de idempotência já utilizada por outra negociação.",
          code: "idempotency_conflict",
        };
      }
      const existingAcc = await getCrmAccountByIdInternal(
        ctx.companyId,
        existingByKey.accountId,
        tx,
      );
      return {
        success: true,
        idempotentReplay: true,
        opportunityId: existingByKey.id,
        conversionStatus:
          existingByKey.conversionStatus === "linked" ? "linked" : "pending_registration",
        clientId: existingAcc?.clientId ?? null,
        clientCreated: false,
        pendingReason: existingByKey.conversionPendingReason,
        version: existingByKey.version,
      };
    }

    const opp = await getCrmOpportunityByIdInternal(ctx.companyId, input.opportunityId, tx);
    if (!opp) {
      return { success: false, error: "Negociação não encontrada.", code: "not_found" };
    }

    if (!canActorAccessCrmOwner(ctx, opp.ownerUserId)) {
      return {
        success: false,
        error: "Você não tem permissão para fechar negociações de outro responsável.",
        code: "forbidden",
      };
    }

    const account = await getCrmAccountByIdInternal(ctx.companyId, opp.accountId, tx);
    if (!account) {
      return { success: false, error: "Ficha comercial não encontrada.", code: "not_found" };
    }

    // Se já foi ganha por outra ação anterior, retorna estado atual sem duplicar
    if (opp.status === "won") {
      return {
        success: true,
        idempotentReplay: true,
        opportunityId: opp.id,
        conversionStatus:
          opp.conversionStatus === "linked" ? "linked" : "pending_registration",
        clientId: account.clientId ?? null,
        clientCreated: false,
        pendingReason: opp.conversionPendingReason,
        version: opp.version,
      };
    }

    const stages = await listCrmPipelineStagesInternal(ctx.companyId, opp.pipelineId, tx);
    const wonStage = stages.find((s) => s.kind === "won");
    if (!wonStage) {
      return {
        success: false,
        error: "Etapa de Ganho não encontrada para este funil.",
        code: "stage_missing",
      };
    }

    // 2. Determinar documento final e atualizar ficha comercial (sem tocar cliente existente silenciosamente)
    const effectiveDocument = docCheck.document ?? account.normalizedDocument ?? null;
    const effectivePersonType =
      docCheck.personType ??
      account.personType ??
      (effectiveDocument
        ? effectiveDocument.length === 14
          ? "organization"
          : "individual"
        : null);

    let linkedClientId: string | null = account.clientId ?? null;
    let clientCreated = false;
    let conversionStatus: "linked" | "pending_registration" = "pending_registration";
    let pendingReason: string | null = null;

    if (linkedClientId) {
      const existingLinked = await getClientByIdInternal(ctx.companyId, linkedClientId, tx);
      if (!existingLinked) {
        linkedClientId = null;
      } else if (existingLinked.archivedAt) {
        conversionStatus = "pending_registration";
        pendingReason =
          "Cliente vinculado encontra-se arquivado no ERP. É necessária revisão manual antes de faturar.";
      } else {
        conversionStatus = "linked";
      }
    }

    if (!linkedClientId && !pendingReason) {
      if (!effectiveDocument || !effectivePersonType) {
        conversionStatus = "pending_registration";
        pendingReason =
          "Venda ganha sem CPF/CNPJ. Complete o documento na ficha para criar ou vincular o cliente no ERP.";
      } else {
        const existingByDoc = await findClientByDocumentInternal(
          ctx.companyId,
          effectiveDocument,
          tx,
        );

        if (existingByDoc) {
          if (existingByDoc.archivedAt) {
            conversionStatus = "pending_registration";
            pendingReason =
              "Já existe um cliente arquivado com este CPF/CNPJ no ERP. Revisão manual necessária.";
          } else {
            linkedClientId = existingByDoc.id;
            conversionStatus = "linked";
          }
        } else {
          const canCreateClient =
            can(ctx, "clients:manage") ||
            (ctx.role === "sales" && bundle.settings.allowSalesCreateClient);

          if (!canCreateClient) {
            conversionStatus = "pending_registration";
            pendingReason =
              "Seu perfil não cria clientes diretamente no ERP. O backoffice/financeiro pode concluir o cadastro em 1 clique.";
          } else {
            try {
              const createdClient = await tx.transaction((sp) =>
                createClientFromCrmInternal(
                  ctx.companyId,
                  {
                    name: input.tradeName?.trim() || account.tradeName || account.name,
                    personType: effectivePersonType,
                    document: effectiveDocument,
                    legalName:
                      effectivePersonType === "organization"
                        ? input.legalName?.trim() || account.name
                        : null,
                    tradeName:
                      effectivePersonType === "organization"
                        ? input.tradeName?.trim() || account.tradeName || account.name
                        : null,
                    email: input.email?.trim() || account.email || null,
                    phone: input.phone?.trim() || account.phone || null,
                  },
                  sp,
                ),
              );
              linkedClientId = createdClient.id;
              clientCreated = true;
              conversionStatus = "linked";
            } catch (err) {
              if (isDuplicateClientDocumentError(err)) {
                const winner = await findClientByDocumentInternal(
                  ctx.companyId,
                  effectiveDocument,
                  tx,
                );
                if (winner && !winner.archivedAt) {
                  linkedClientId = winner.id;
                  conversionStatus = "linked";
                } else {
                  conversionStatus = "pending_registration";
                  pendingReason =
                    "Documento em conflito ou arquivado no ERP durante o fechamento. Revise o cadastro.";
                }
              } else {
                throw err;
              }
            }
          }
        }
      }
    }

    // 3. Atualizar ficha comercial com documento/vínculo (mantendo o mesmo accountId)
    await updateCrmAccountInternal(
      ctx.companyId,
      account.id,
      {
        ...(linkedClientId && !account.clientId ? { clientId: linkedClientId } : {}),
        ...(effectiveDocument && !account.normalizedDocument
          ? { normalizedDocument: effectiveDocument }
          : {}),
        ...(effectivePersonType && !account.personType ? { personType: effectivePersonType } : {}),
        ...(input.email?.trim() && !account.email ? { email: input.email.trim() } : {}),
        ...(input.phone?.trim() && !account.phone ? { phone: input.phone.trim() } : {}),
      },
      tx,
    );

    const now = new Date();
    const updatedOpp = await updateCrmOpportunityVersionedInternal(
      ctx.companyId,
      opp.id,
      input.version,
      {
        stageId: wonStage.id,
        status: "won",
        isInboxLead: false,
        saleType: input.saleType ?? opp.saleType,
        conversionStatus,
        conversionPendingReason: pendingReason,
        winIdempotencyKey: input.idempotencyKey,
        stageEnteredAt: now,
        wonAt: now,
        lostAt: null,
        lossReasonId: null,
        lossNotes: null,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      tx,
    );

    if (!updatedOpp) {
      return {
        success: false,
        error:
          "Esta negociação foi atualizada por outro usuário enquanto você fechava. Recarregue e tente novamente.",
        code: "version_conflict",
      };
    }

    // Se acabamos de vincular o cliente, reconcilia outras vendas ganhas pendentes da mesma ficha
    if (conversionStatus === "linked" && linkedClientId) {
      await markPendingRegistrationsLinkedForAccountInternal(ctx.companyId, account.id, tx);
    }

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: account.id,
        opportunityId: opp.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "opportunity_won",
        idempotencyKey: `win:${input.idempotencyKey}`,
        summary:
          conversionStatus === "linked"
            ? clientCreated
              ? "Venda marcada como ganha e novo cliente criado no ERP (faturamento em lote desabilitado)."
              : "Venda marcada como ganha e vinculada ao cliente já existente no ERP."
            : `Venda marcada como ganha com cadastro pendente: ${pendingReason}`,
        metadata: {
          previousStageId: opp.stageId,
          wonStageId: wonStage.id,
          conversionStatus,
          clientLinked: Boolean(linkedClientId),
          clientCreated,
        },
      },
      tx,
    );

    return {
      success: true,
      idempotentReplay: false,
      opportunityId: updatedOpp.id,
      conversionStatus,
      clientId: linkedClientId,
      clientCreated,
      pendingReason,
      version: updatedOpp.version,
    };
  });
}

/**
 * Conclui o vínculo/criação de cliente ERP para uma ficha comercial que teve vendas ganhas pendentes.
 */
export async function resolvePendingClientRegistrationService(
  ctx: CompanyContext,
  input: {
    accountId: string;
    document: string;
    personType?: "individual" | "organization" | null;
    legalName?: string | null;
    tradeName?: string | null;
    email?: string | null;
    phone?: string | null;
  },
  actorLabel?: string | null,
): Promise<
  | { success: true; clientId: string; clientCreated: boolean; reconciledOpportunities: number }
  | { success: false; error: string }
> {
  if (!can(ctx, "crm:win-opportunity")) {
    throw new ForbiddenError();
  }

  const bundle = await assertCrmEnabledForCompany(ctx.companyId);
  const docCheck = resolveValidatedDocument(input.document, input.personType);
  if (!docCheck.ok || !docCheck.document || !docCheck.personType) {
    return {
      success: false,
      error: !docCheck.ok ? docCheck.error : "Informe um CPF ou CNPJ válido.",
    };
  }

  const normalizedDocument = docCheck.document;
  const resolvedPersonType = docCheck.personType;

  return db.transaction(async (tx) => {
    const account = await getCrmAccountByIdInternal(ctx.companyId, input.accountId, tx);
    if (!account) {
      return { success: false, error: "Ficha comercial não encontrada." };
    }
    if (!canActorAccessCrmOwner(ctx, account.ownerUserId)) {
      return { success: false, error: "Sem permissão para alterar esta ficha." };
    }

    const existingClient = await findClientByDocumentInternal(
      ctx.companyId,
      normalizedDocument,
      tx,
    );

    let clientId: string;
    let clientCreated = false;

    if (existingClient) {
      if (existingClient.archivedAt) {
        return {
          success: false,
          error:
            "Existe um cliente arquivado com este CPF/CNPJ no ERP. Reative-o manualmente em Clientes antes de vincular.",
        };
      }
      clientId = existingClient.id;
    } else {
      const canCreate =
        can(ctx, "clients:manage") ||
        (ctx.role === "sales" && bundle.settings.allowSalesCreateClient);
      if (!canCreate) {
        return {
          success: false,
          error: "Apenas backoffice ou administrador podem criar o cliente no ERP.",
        };
      }
      const created = await createClientFromCrmInternal(
        ctx.companyId,
        {
          name: input.tradeName?.trim() || account.tradeName || account.name,
          personType: resolvedPersonType,
          document: normalizedDocument,
          legalName:
            resolvedPersonType === "organization"
              ? input.legalName?.trim() || account.name
              : null,
          tradeName:
            resolvedPersonType === "organization"
              ? input.tradeName?.trim() || account.tradeName || account.name
              : null,
          email: input.email?.trim() || account.email || null,
          phone: input.phone?.trim() || account.phone || null,
        },
        tx,
      );
      clientId = created.id;
      clientCreated = true;
    }

    await updateCrmAccountInternal(
      ctx.companyId,
      account.id,
      {
        clientId,
        normalizedDocument,
        personType: resolvedPersonType,
      },
      tx,
    );

    const reconciled = await markPendingRegistrationsLinkedForAccountInternal(
      ctx.companyId,
      account.id,
      tx,
    );

    await appendCrmEventInternal(
      ctx.companyId,
      {
        accountId: account.id,
        actorUserId: ctx.userId,
        actorLabel: actorLabel ?? null,
        eventType: "client_linked",
        summary: clientCreated
          ? `Cadastro ERP concluído (lote desabilitado) e ${reconciled.length} venda(s) pendente(s) reconciliada(s).`
          : `Ficha vinculada ao cliente ERP existente e ${reconciled.length} venda(s) reconciliada(s).`,
        metadata: {
          clientId,
          clientCreated,
          reconciledCount: reconciled.length,
        },
      },
      tx,
    );

    return {
      success: true,
      clientId,
      clientCreated,
      reconciledOpportunities: reconciled.length,
    };
  });
}
