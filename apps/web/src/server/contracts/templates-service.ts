import "server-only";

import { CONTRACT_STARTER_TEMPLATES } from "@/lib/contract-starter-templates";
import {
  buildSampleRenderContext,
  renderTiptapDocToSafeHtml,
  resolveTiptapDocWithContext,
} from "@/lib/contract-variables";
import { buildContractRenderContext } from "@/server/contracts/context-builder";
import { renderContractContentPdfBuffer } from "@/server/contracts/document-pdf";
import { ForbiddenError, type CompanyContext } from "@/server/dal/context";
import {
  createContractTemplateInternal,
  getContractTemplateByIdInternal,
  listContractTemplatesInternal,
  type ContractTemplateRecord,
} from "@/server/dal/contract-templates";
import { can } from "@/server/policies";

/**
 * Importa os 5 modelos iniciais prontos para uma empresa (evitando duplicar nomes já existentes).
 */
export async function importStarterTemplatesForCompanyService(
  ctx: CompanyContext,
): Promise<{ createdCount: number; templates: ContractTemplateRecord[] }> {
  if (!can(ctx, "contract-templates:manage")) {
    throw new ForbiddenError();
  }

  const existing = await listContractTemplatesInternal(ctx.companyId);
  const existingNames = new Set(existing.map((t) => t.name.trim().toLowerCase()));

  const created: ContractTemplateRecord[] = [];
  for (const seed of CONTRACT_STARTER_TEMPLATES) {
    if (existingNames.has(seed.name.trim().toLowerCase())) {
      continue;
    }
    const row = await createContractTemplateInternal(ctx.companyId, {
      name: seed.name,
      description: seed.description,
      category: seed.category,
      sourceScope: seed.sourceScope,
      contentJson: seed.contentJson,
      customFieldsSchema: seed.customFieldsSchema,
      defaultSignersConfig: seed.defaultSignersConfig,
      pageSettingsJson: seed.pageSettingsJson,
      isActive: true,
      isStarter: true,
      createdByUserId: ctx.userId,
    });
    created.push(row);
  }

  return { createdCount: created.length, templates: created };
}

/**
 * Renderiza preview de um modelo (ou rascunho no editor) usando dados reais de um contrato/cliente
 * ou dados fictícios realistas para validação visual e PDF de teste.
 */
export async function previewTemplateRenderService(
  ctx: CompanyContext,
  params: {
    templateId?: string | null;
    contentJson?: ContractTemplateRecord["contentJson"] | null;
    title?: string;
    pageSettings?: ContractTemplateRecord["pageSettingsJson"] | null;
    contractId?: string | null;
    clientId?: string | null;
    proposalId?: string | null;
    customFields?: Record<string, string> | null;
  },
): Promise<{
  resolvedHtml: string;
  pdfBuffer: Buffer;
}> {
  if (!can(ctx, "contract-templates:read") && !can(ctx, "contract-documents:read")) {
    throw new ForbiddenError();
  }

  let contentJson = params.contentJson ?? null;
  let pageSettings = params.pageSettings ?? null;
  let title = params.title || "Prévia de Modelo";

  if (!contentJson && params.templateId) {
    const tpl = await getContractTemplateByIdInternal(ctx.companyId, params.templateId);
    if (!tpl) {
      throw new Error("template-not-found");
    }
    contentJson = tpl.contentJson;
    pageSettings = tpl.pageSettingsJson;
    title = tpl.name;
  }

  if (!contentJson) {
    throw new Error("content-required");
  }

  const hasRealSource = Boolean(params.contractId || params.clientId || params.proposalId);
  const context = hasRealSource
    ? await buildContractRenderContext({
        companyId: ctx.companyId,
        documentCode: "PREV-TESTE",
        contractId: params.contractId,
        clientId: params.clientId,
        proposalId: params.proposalId,
        customFields: params.customFields,
      })
    : buildSampleRenderContext();

  const resolvedDoc = resolveTiptapDocWithContext(contentJson, context);
  const resolvedHtml = renderTiptapDocToSafeHtml(resolvedDoc);

  const pdfBuffer = await renderContractContentPdfBuffer({
    title,
    code: "PRÉVIA",
    companyName: context.company.legalName || context.company.name,
    companySubtitle: pageSettings?.headerSubtitle || title,
    contentJson: resolvedDoc,
    pageSettings,
    isDraftWatermark: true,
  });

  return { resolvedHtml, pdfBuffer };
}
