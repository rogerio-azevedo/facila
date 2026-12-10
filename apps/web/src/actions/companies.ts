"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  actAsCompanySchema,
  companyProfileSchema,
  deleteCompanySchema,
  platformCreateCompanySchema,
  platformUpdateCompanySchema,
  type CompanyProfileFormState,
  type PlatformCompanyActionState,
} from "@/schemas/companies";
import { userSchema } from "@/schemas/users";
import { auth, updateSession } from "@/server/auth";
import { generateOpaqueToken, hashOpaqueToken } from "@/server/auth/tokens";
import {
  countAccountsPayableForCompanyInternal,
  deleteAllAccountsPayableForCompanyInternal,
} from "@/server/dal/accounts-payable";
import {
  countAccountsReceivableForCompanyInternal,
  deleteAllAccountsReceivableForCompanyInternal,
} from "@/server/dal/accounts-receivable";
import { countBankAccountsForCompanyInternal } from "@/server/dal/bank-accounts";
import { deleteAllBankReconciliationRulesForCompanyInternal } from "@/server/dal/bank-reconciliation-rules";
import { deleteAllBankTransactionsForCompanyInternal } from "@/server/dal/bank-transactions";
import { deleteAllBillingRunItemsForCompanyInternal } from "@/server/dal/billing-run-items";
import { countClientsForCompanyInternal } from "@/server/dal/clients";
import {
  createCompany,
  deleteCompanyByPlatform,
  findCompanyBySlug,
  getCompanyById,
  isDuplicateCompanySlugError,
  updateActiveCompanyProfile,
  updateCompanyByPlatform,
} from "@/server/dal/companies";
import { recordCompanyAccessEventInternal } from "@/server/dal/company-access-events";
import { deleteCompanyFinanceSettingsForCompanyInternal } from "@/server/dal/company-finance-settings";
import {
  countPendingInvitationsForCompanyInternal,
  createInvitationInternal,
} from "@/server/dal/company-invitations";
import {
  addMember,
  countMembersForCompanyInternal,
  getActiveMembership,
  getMembership,
} from "@/server/dal/company-members";
import {
  ForbiddenError,
  requireAuthContext,
  requirePlatformContext,
} from "@/server/dal/context";
import {
  countContractsForCompanyInternal,
  deleteAllContractsForCompanyInternal,
} from "@/server/dal/contracts";
import {
  clearProxyReferencesForCompanyInternal,
  countIssuersForCompanyInternal,
} from "@/server/dal/issuers";
import {
  countServiceInvoicesForCompanyInternal,
  deleteAllServiceInvoicesForCompanyInternal,
} from "@/server/dal/service-invoices";
import {
  countSuppliersForCompanyInternal,
  deleteAllSuppliersForCompanyInternal,
} from "@/server/dal/suppliers";
import {
  createUser,
  findUserByEmail,
  getHomePathForCompanyRole,
  isSuperAdminEmail,
  updateUserLastActiveCompanyInternal,
} from "@/server/dal/users";
import { db } from "@/server/db";
import { trySendCompanyInvitationEmail } from "@/server/email/access-emails";
import { seedChartOfAccountsForCompany } from "@/server/finance/seed-chart-of-accounts";
import { can } from "@/server/policies";
import { deleteCompanyR2Objects } from "@/server/storage/r2-client";

export type CompanyDeletionSummary = {
  members: number;
  pendingInvitations: number;
  clients: number;
  contracts: number;
  accountsReceivable: number;
  accountsPayable: number;
  serviceInvoices: number;
  issuers: number;
  bankAccounts: number;
  suppliers: number;
};

export type CompanyDeletionSummaryResult =
  | { success: true; summary: CompanyDeletionSummary }
  | { success: false; error: string };

export async function createCompanyAction(input: unknown): Promise<PlatformCompanyActionState> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const payload = (input ?? {}) as {
    name?: unknown;
    legalName?: unknown;
    document?: unknown;
    email?: unknown;
    phone?: unknown;
    logoUrl?: unknown;
    adminName?: unknown;
    adminEmail?: unknown;
    adminPassword?: unknown;
  };

  const companyParsed = platformCreateCompanySchema.safeParse({
    name: payload.name,
    legalName: payload.legalName,
    document: payload.document,
    email: payload.email,
    phone: payload.phone,
    logoUrl: payload.logoUrl,
  });

  const rawPassword = typeof payload.adminPassword === "string" ? payload.adminPassword.trim() : "";
  const hasPassword = rawPassword.length > 0;

  let inviteUrl: string | undefined;
  let companyId: string | undefined;

  if (hasPassword) {
    const adminParsed = userSchema.safeParse({
      name: payload.adminName,
      email: payload.adminEmail,
      password: payload.adminPassword,
    });

    if (!companyParsed.success || !adminParsed.success) {
      const companyErrors = companyParsed.success ? {} : companyParsed.error.flatten().fieldErrors;
      const adminErrors = adminParsed.success
        ? {}
        : {
            adminName: adminParsed.error.flatten().fieldErrors.name,
            adminEmail: adminParsed.error.flatten().fieldErrors.email,
            adminPassword: adminParsed.error.flatten().fieldErrors.password,
          };

      return { errors: { ...companyErrors, ...adminErrors } };
    }

    await db.transaction(async (tx) => {
      let user = await findUserByEmail(adminParsed.data.email, tx);

      if (!user) {
        user = await createUser(
          {
            ...adminParsed.data,
            platformRole: isSuperAdminEmail(adminParsed.data.email) ? "super_admin" : "user",
          },
          tx,
        );
      }

      const company = await createCompany(companyParsed.data, tx);
      companyId = company.id;
      await seedChartOfAccountsForCompany(company.id, tx);
      const existingMembership = await getMembership(user.id, company.id, tx);

      if (!existingMembership) {
        await addMember(
          {
            companyId: company.id,
            userId: user.id,
            role: "admin",
          },
          tx,
        );
      }
    });
  } else {
    // Modo convite de primeiro acesso (sem senha pré-definida)
    const emailParsed = z
      .string()
      .trim()
      .email({ message: "E-mail inválido" })
      .safeParse(payload.adminEmail);

    if (!companyParsed.success || !emailParsed.success) {
      const companyErrors = companyParsed.success ? {} : companyParsed.error.flatten().fieldErrors;
      return {
        errors: {
          ...companyErrors,
          adminEmail: emailParsed.success ? undefined : ["E-mail inválido"],
        },
      };
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    let createdCompanyName = companyParsed.data.name;

    await db.transaction(async (tx) => {
      const company = await createCompany(companyParsed.data, tx);
      companyId = company.id;
      createdCompanyName = company.name;
      await seedChartOfAccountsForCompany(company.id, tx);

      const invitation = await createInvitationInternal(
        {
          companyId: company.id,
          email: emailParsed.data.toLowerCase(),
          role: "admin",
          tokenHash,
          invitedByUserId: ctx.userId,
          expiresAt,
        },
        tx,
      );

      await recordCompanyAccessEventInternal(
        {
          companyId: company.id,
          actorUserId: ctx.userId,
          targetInvitationId: invitation.id,
          targetEmail: invitation.email,
          eventType: "invitation_created",
          afterSnapshot: { role: "admin", expiresAt: expiresAt.toISOString() },
        },
        tx,
      );

      inviteUrl = `/invite/${rawToken}`;
    });

    if (inviteUrl) {
      await trySendCompanyInvitationEmail({
        toEmail: emailParsed.data.toLowerCase(),
        companyName: createdCompanyName,
        role: "admin",
        invitePath: inviteUrl,
        expiresAt,
      });
    }
  }

  revalidatePath("/platform/companies");
  return { success: true, companyId, inviteUrl };
}

export async function createCompanyFormAction(
  _prev: { error?: string; success?: boolean; inviteUrl?: string },
  formData: FormData,
): Promise<{ error?: string; success?: boolean; inviteUrl?: string }> {
  const result = await createCompanyAction({
    name: formData.get("name"),
    adminName: formData.get("adminName"),
    adminEmail: formData.get("adminEmail"),
    adminPassword: formData.get("adminPassword"),
  });

  if (result.errors) {
    return { error: "Dados inválidos. Verifique os campos preenchidos." };
  }

  return { success: true, inviteUrl: result.inviteUrl };
}

export async function updateCompanyByPlatformAction(
  companyId: string,
  input: unknown,
): Promise<PlatformCompanyActionState> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const idParsed = z.uuid().safeParse(companyId);
  if (!idParsed.success) {
    return { errors: { form: ["Empresa inválida."] } };
  }

  const parsed = platformUpdateCompanySchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const existing = await getCompanyById(idParsed.data);
  if (!existing) {
    return { errors: { form: ["Empresa não encontrada."] } };
  }

  if (parsed.data.slug !== existing.slug) {
    const slugOwner = await findCompanyBySlug(parsed.data.slug);
    if (slugOwner && slugOwner.id !== existing.id) {
      return {
        errors: {
          slug: ["Este slug já está em uso por outra empresa."],
        },
      };
    }
  }

  try {
    const updated = await updateCompanyByPlatform(idParsed.data, parsed.data);
    if (!updated) {
      return { errors: { form: ["Empresa não encontrada."] } };
    }
  } catch (error) {
    if (isDuplicateCompanySlugError(error)) {
      return {
        errors: {
          slug: ["Este slug já está em uso por outra empresa."],
        },
      };
    }
    throw error;
  }

  revalidatePath("/platform/companies");
  revalidatePath("/dashboard");
  return { success: true, companyId: idParsed.data };
}

export async function getCompanyDeletionSummaryAction(
  companyId: string,
): Promise<CompanyDeletionSummaryResult> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const idParsed = z.uuid().safeParse(companyId);
  if (!idParsed.success) {
    return { success: false, error: "Empresa inválida." };
  }

  const company = await getCompanyById(idParsed.data);
  if (!company) {
    return { success: false, error: "Empresa não encontrada." };
  }

  const [
    members,
    pendingInvitations,
    clients,
    contracts,
    accountsReceivable,
    accountsPayable,
    serviceInvoices,
    issuers,
    bankAccounts,
    suppliers,
  ] = await Promise.all([
    countMembersForCompanyInternal(company.id),
    countPendingInvitationsForCompanyInternal(company.id),
    countClientsForCompanyInternal(company.id),
    countContractsForCompanyInternal(company.id),
    countAccountsReceivableForCompanyInternal(company.id),
    countAccountsPayableForCompanyInternal(company.id),
    countServiceInvoicesForCompanyInternal(company.id),
    countIssuersForCompanyInternal(company.id),
    countBankAccountsForCompanyInternal(company.id),
    countSuppliersForCompanyInternal(company.id),
  ]);

  return {
    success: true,
    summary: {
      members,
      pendingInvitations,
      clients,
      contracts,
      accountsReceivable,
      accountsPayable,
      serviceInvoices,
      issuers,
      bankAccounts,
      suppliers,
    },
  };
}

export async function deleteCompanyAction(input: unknown): Promise<PlatformCompanyActionState> {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const parsed = deleteCompanySchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const company = await getCompanyById(parsed.data.companyId);
  if (!company) {
    return { errors: { form: ["Empresa não encontrada."] } };
  }

  if (parsed.data.confirmSlug !== company.slug.toLowerCase()) {
    return {
      errors: {
        confirmSlug: ["O slug digitado não confere com a empresa selecionada."],
      },
    };
  }

  await db.transaction(async (tx) => {
    // Remove tabelas com FK ON DELETE RESTRICT ou sem FK direta em ordem topológica (folhas -> raízes)
    await deleteAllBankTransactionsForCompanyInternal(company.id, tx);
    await deleteAllBankReconciliationRulesForCompanyInternal(company.id, tx);
    await deleteAllBillingRunItemsForCompanyInternal(company.id, tx);
    await deleteAllAccountsPayableForCompanyInternal(company.id, tx);
    await deleteAllServiceInvoicesForCompanyInternal(company.id, tx);
    await deleteAllAccountsReceivableForCompanyInternal(company.id, tx);
    await deleteAllContractsForCompanyInternal(company.id, tx);
    await deleteAllSuppliersForCompanyInternal(company.id, tx);
    await deleteCompanyFinanceSettingsForCompanyInternal(company.id, tx);
    await clearProxyReferencesForCompanyInternal(company.id, tx);

    // Demais tabelas (clientes, emissores, endereços, contas bancárias, plano de contas,
    // centros de custo, lotes, membros e convites) fazem ON DELETE CASCADE sem restrições.
    await deleteCompanyByPlatform(company.id, tx);
  });

  // Limpeza best-effort dos arquivos da empresa no R2 após commit no banco
  await deleteCompanyR2Objects(company.id).catch((err) => {
    console.warn(`[deleteCompanyAction] Falha ao limpar arquivos R2 da empresa ${company.id}:`, err);
  });

  revalidatePath("/platform/companies");
  return { success: true, companyId: company.id };
}

export async function actAsCompanyAction(input: unknown) {
  const ctx = await requireAuthContext();
  if (!can(ctx, "platform:act-as")) {
    throw new ForbiddenError();
  }

  const parsed = actAsCompanySchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Empresa inválida" };
  }

  const company = await getCompanyById(parsed.data.companyId);
  if (!company) {
    return { error: "Empresa não encontrada" };
  }

  await updateSession({
    user: {
      activeCompanyId: company.id,
      companyRole: null,
      isActingAs: true,
    },
  });

  revalidatePath("/dashboard");
  redirect("/dashboard");
}

export async function actAsCompanyFormAction(formData: FormData) {
  const companyId = formData.get("companyId");
  await actAsCompanyAction({ companyId });
}

export async function stopActAsCompanyAction() {
  const ctx = await requireAuthContext();
  if (ctx.kind !== "company" || !ctx.isActingAs) {
    throw new ForbiddenError();
  }

  await updateSession({
    user: {
      activeCompanyId: null,
      companyRole: null,
      isActingAs: false,
    },
  });

  revalidatePath("/platform/companies");
  redirect("/platform/companies");
}

export async function switchCompanyAction(companyId: string) {
  const session = await auth();
  if (!session?.user?.id || session.user.accessInvalidated) {
    redirect("/login");
  }

  if (session.user.platformRole === "super_admin") {
    return actAsCompanyAction({ companyId });
  }

  const membership = await getActiveMembership(session.user.id, companyId);
  if (!membership) {
    throw new ForbiddenError("Você não possui acesso ativo a esta empresa.");
  }

  await updateUserLastActiveCompanyInternal(session.user.id, companyId);

  await updateSession({
    user: {
      activeCompanyId: companyId,
      isActingAs: false,
    },
  });

  const landingPath = getHomePathForCompanyRole(membership.role);
  revalidatePath("/dashboard");
  revalidatePath("/crm");
  revalidatePath("/field");
  revalidatePath("/select-company");
  redirect(landingPath);
}

export async function updateCompanyProfileAction(
  input: unknown,
): Promise<CompanyProfileFormState> {
  const parsed = companyProfileSchema.safeParse(input);
  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const updated = await updateActiveCompanyProfile(parsed.data);
  if (!updated) {
    return { errors: { form: ["Empresa não encontrada"] } };
  }

  revalidatePath("/finance/settings");
  revalidatePath("/dashboard");
  return { success: true };
}
