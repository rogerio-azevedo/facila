import "server-only";

import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";

import type { ContractTemplateCategory, ContractTemplateInput } from "@/schemas/contract-templates";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db, type DbTransaction } from "@/server/db";
import {
  contractTemplates,
  type TemplateCustomFieldDef,
  type TemplateDefaultSignerConfig,
  type TemplatePageSettings,
  type TiptapDocJson,
} from "@/server/db/schema";
import { can } from "@/server/policies";

export type ContractTemplateRecord = typeof contractTemplates.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listContractTemplates(options?: {
  q?: string;
  category?: ContractTemplateCategory;
  activeOnly?: boolean;
}): Promise<ContractTemplateRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-templates:read")) {
    throw new ForbiddenError();
  }

  const conditions = [
    eq(contractTemplates.companyId, ctx.companyId),
    isNull(contractTemplates.archivedAt),
  ];

  if (options?.activeOnly) {
    conditions.push(eq(contractTemplates.isActive, true));
  }
  if (options?.category) {
    conditions.push(eq(contractTemplates.category, options.category));
  }
  if (options?.q?.trim()) {
    const term = `%${options.q.trim()}%`;
    conditions.push(
      or(ilike(contractTemplates.name, term), ilike(contractTemplates.description, term))!,
    );
  }

  return db
    .select()
    .from(contractTemplates)
    .where(and(...conditions))
    .orderBy(desc(contractTemplates.updatedAt));
}

export async function listContractTemplatesInternal(
  companyId: string,
  tx?: DbTransaction,
): Promise<ContractTemplateRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(contractTemplates)
    .where(and(eq(contractTemplates.companyId, companyId), isNull(contractTemplates.archivedAt)))
    .orderBy(desc(contractTemplates.updatedAt));
}

export async function getContractTemplateById(
  templateId: string,
): Promise<ContractTemplateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-templates:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.contractTemplates.findFirst({
    where: and(
      eq(contractTemplates.id, templateId),
      eq(contractTemplates.companyId, ctx.companyId),
      isNull(contractTemplates.archivedAt),
    ),
  });
  return row ?? null;
}

export async function getContractTemplateByIdInternal(
  companyId: string,
  templateId: string,
  tx?: DbTransaction,
): Promise<ContractTemplateRecord | null> {
  const row = await dbOrTx(tx).query.contractTemplates.findFirst({
    where: and(
      eq(contractTemplates.id, templateId),
      eq(contractTemplates.companyId, companyId),
      isNull(contractTemplates.archivedAt),
    ),
  });
  return row ?? null;
}

export async function createContractTemplate(
  input: ContractTemplateInput,
  options?: { isStarter?: boolean; tx?: DbTransaction },
): Promise<ContractTemplateRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-templates:manage")) {
    throw new ForbiddenError();
  }

  return createContractTemplateInternal(
    ctx.companyId,
    {
      ...input,
      isStarter: options?.isStarter ?? false,
      createdByUserId: ctx.userId,
    },
    options?.tx,
  );
}

export async function createContractTemplateInternal(
  companyId: string,
  data: {
    name: string;
    description?: string | null;
    category: ContractTemplateRecord["category"];
    sourceScope: ContractTemplateRecord["sourceScope"];
    contentJson: TiptapDocJson;
    customFieldsSchema: TemplateCustomFieldDef[];
    defaultSignersConfig: TemplateDefaultSignerConfig[];
    pageSettingsJson: TemplatePageSettings;
    isActive?: boolean;
    isStarter?: boolean;
    createdByUserId?: string | null;
  },
  tx?: DbTransaction,
): Promise<ContractTemplateRecord> {
  const [row] = await dbOrTx(tx)
    .insert(contractTemplates)
    .values({
      companyId,
      name: data.name,
      description: data.description ?? null,
      category: data.category,
      sourceScope: data.sourceScope,
      contentJson: data.contentJson,
      customFieldsSchema: data.customFieldsSchema,
      defaultSignersConfig: data.defaultSignersConfig,
      pageSettingsJson: data.pageSettingsJson,
      isActive: data.isActive ?? true,
      isStarter: data.isStarter ?? false,
      createdByUserId: data.createdByUserId ?? null,
    })
    .returning();

  return row!;
}

export async function updateContractTemplate(
  templateId: string,
  input: ContractTemplateInput,
  tx?: DbTransaction,
): Promise<ContractTemplateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-templates:manage")) {
    throw new ForbiddenError();
  }

  const [row] = await dbOrTx(tx)
    .update(contractTemplates)
    .set({
      name: input.name,
      description: input.description,
      category: input.category,
      sourceScope: input.sourceScope,
      contentJson: input.contentJson,
      customFieldsSchema: input.customFieldsSchema,
      defaultSignersConfig: input.defaultSignersConfig,
      pageSettingsJson: input.pageSettingsJson,
      isActive: input.isActive,
      version: sql`${contractTemplates.version} + 1`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contractTemplates.id, templateId),
        eq(contractTemplates.companyId, ctx.companyId),
        isNull(contractTemplates.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}

export async function archiveContractTemplate(
  templateId: string,
  tx?: DbTransaction,
): Promise<ContractTemplateRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-templates:manage")) {
    throw new ForbiddenError();
  }

  const [row] = await dbOrTx(tx)
    .update(contractTemplates)
    .set({
      isActive: false,
      archivedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(contractTemplates.id, templateId),
        eq(contractTemplates.companyId, ctx.companyId),
        isNull(contractTemplates.archivedAt),
      ),
    )
    .returning();

  return row ?? null;
}
