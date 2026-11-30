"use server";

import { revalidatePath } from "next/cache";

import {
  financialCategorySchema,
  financialCategoryUpdateSchema,
  type FinancialCategoryFormState,
} from "@/schemas/financial-categories";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  archiveFinancialCategory,
  createFinancialCategory,
  updateFinancialCategory,
} from "@/server/dal/financial-categories";
import { db } from "@/server/db";
import { seedChartOfAccountsForCompany } from "@/server/finance/seed-chart-of-accounts";
import { can } from "@/server/policies";

export async function createFinancialCategoryAction(
  input: unknown,
): Promise<FinancialCategoryFormState> {
  const parsed = financialCategorySchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const created = await createFinancialCategory(parsed.data);
    revalidatePath("/finance/settings");
    revalidatePath("/suppliers");
    return { success: true, categoryId: created.id };
  } catch (error) {
    if (error instanceof Error && error.message === "parent-category-not-found") {
      return { errors: { parentId: ["Categoria pai não encontrada"] } };
    }
    throw error;
  }
}

export async function updateFinancialCategoryAction(
  categoryId: string,
  input: unknown,
): Promise<FinancialCategoryFormState> {
  const parsed = financialCategoryUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const updated = await updateFinancialCategory(categoryId, parsed.data);
    if (!updated) {
      return { errors: { form: ["Categoria não encontrada"] } };
    }
    revalidatePath("/finance/settings");
    revalidatePath("/suppliers");
    return { success: true, categoryId: updated.id };
  } catch (error) {
    if (error instanceof Error && error.message === "parent-category-self") {
      return { errors: { parentId: ["Uma categoria não pode ser pai de si mesma"] } };
    }
    if (error instanceof Error && error.message === "parent-category-not-found") {
      return { errors: { parentId: ["Categoria pai não encontrada"] } };
    }
    throw error;
  }
}

export async function archiveFinancialCategoryAction(
  categoryId: string,
): Promise<FinancialCategoryFormState> {
  try {
    const archived = await archiveFinancialCategory(categoryId);
    if (!archived) {
      return { errors: { form: ["Categoria não encontrada"] } };
    }
    revalidatePath("/finance/settings");
    revalidatePath("/suppliers");
    return { success: true, categoryId: archived.id };
  } catch (error) {
    if (error instanceof Error && error.message === "system-category-cannot-archive") {
      return {
        errors: {
          form: ["Categorias padrão do sistema não podem ser arquivadas."],
        },
      };
    }
    throw error;
  }
}

export async function seedDefaultFinancialCategoriesAction(): Promise<{
  success?: boolean;
  createdCount?: number;
  error?: string;
}> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "financial-categories:manage")) {
    throw new ForbiddenError();
  }

  const result = await db.transaction((tx) => seedChartOfAccountsForCompany(ctx.companyId, tx));
  revalidatePath("/finance/settings");
  revalidatePath("/suppliers");
  return { success: true, createdCount: result.createdCount };
}
