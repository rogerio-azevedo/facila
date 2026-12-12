"use server";

import { revalidatePath } from "next/cache";

import {
  crmCreateDirectServiceReceivablesFromCrmSchema,
  crmCreateDraftSalesOrderFromCrmSchema,
  crmCreateServiceOrderFromCrmSchema,
  crmOpportunityLinkSchema,
} from "@/schemas/crm-opportunity-links";
import { auth } from "@/server/auth";
import {
  createDirectServiceReceivablesFromCrmService,
  createDraftSalesOrderFromCrmService,
  createServiceOrderFromCrmService,
  linkErpDocumentToOpportunityService,
} from "@/server/crm/erp-handoff-service";
import { requireCompanyContext } from "@/server/dal/context";

export async function createServiceOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId?: string | null;
  title: string;
  description?: string | null;
  priority?: "low" | "normal" | "high" | "urgent";
  itemScope?: "all_one_time" | "services_only" | "selected_items";
  selectedProposalItemIds?: string[];
  allowDuplicate?: boolean;
}) {
  const ctx = await requireCompanyContext();
  const parsed = crmCreateServiceOrderFromCrmSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para abertura de OS.",
    };
  }
  const session = await auth();
  const res = await createServiceOrderFromCrmService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    if (parsed.data.proposalId) revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
    revalidatePath("/crm/proposals");
    revalidatePath("/service-orders");
  }
  return res;
}

export async function createDraftSalesOrderFromCrmAction(input: {
  opportunityId: string;
  proposalId: string;
  allowDuplicate?: boolean;
}) {
  const ctx = await requireCompanyContext();
  const parsed = crmCreateDraftSalesOrderFromCrmSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para geração do pedido.",
    };
  }
  const session = await auth();
  const res = await createDraftSalesOrderFromCrmService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
    revalidatePath("/crm/proposals");
    revalidatePath("/sales");
  }
  return res;
}

export async function createDirectServiceReceivablesFromCrmAction(input: {
  opportunityId: string;
  proposalId: string;
  firstDueDate: string;
  installmentsCount?: number;
  paymentMethod?: "pix" | "boleto" | "transfer" | "cash" | "credit_card" | "debit_card" | "other";
  description?: string | null;
  allowDuplicate?: boolean;
}) {
  const ctx = await requireCompanyContext();
  const parsed = crmCreateDirectServiceReceivablesFromCrmSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false as const,
      error: parsed.error.issues[0]?.message ?? "Dados inválidos para faturamento direto.",
    };
  }
  const session = await auth();
  const res = await createDirectServiceReceivablesFromCrmService(
    ctx,
    parsed.data,
    session?.user?.name ?? session?.user?.email ?? null,
  );
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
    revalidatePath("/crm/proposals");
    revalidatePath("/accounts-receivable");
  }
  return res;
}

export async function linkErpDocumentToOpportunityAction(
  input: unknown,
): Promise<{ success: true } | { success: false; error: string }> {
  const ctx = await requireCompanyContext();

  const parsed = crmOpportunityLinkSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos para vincular documento." };
  }

  const res = await linkErpDocumentToOpportunityService(ctx, parsed.data);
  if (res.success) {
    revalidatePath(`/crm/opportunities/${parsed.data.opportunityId}`);
    if (parsed.data.proposalId) revalidatePath(`/crm/proposals/${parsed.data.proposalId}`);
  }
  return res;
}
