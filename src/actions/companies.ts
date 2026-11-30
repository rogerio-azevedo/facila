"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import {
  actAsCompanySchema,
  companyProfileSchema,
  createCompanySchema,
  type CompanyProfileFormState,
} from "@/schemas/companies";
import { userSchema } from "@/schemas/users";
import { updateSession } from "@/server/auth";
import { addMember, getMembership } from "@/server/dal/company-members";
import {
  createCompany,
  getCompanyById,
  updateActiveCompanyProfile,
} from "@/server/dal/companies";
import { createInvitation } from "@/server/dal/company-invitations";
import {
  ForbiddenError,
  requireAuthContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { createUser, findUserByEmail, isSuperAdminEmail } from "@/server/dal/users";
import { db } from "@/server/db";
import { seedChartOfAccountsForCompany } from "@/server/finance/seed-chart-of-accounts";
import { can } from "@/server/policies";

export async function createCompanyAction(input: unknown) {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const payload = input as {
    name?: unknown;
    adminName?: unknown;
    adminEmail?: unknown;
    adminPassword?: unknown;
  };

  const companyParsed = createCompanySchema.safeParse({ name: payload.name });
  const rawPassword = typeof payload.adminPassword === "string" ? payload.adminPassword.trim() : "";
  const hasPassword = rawPassword.length > 0;

  let inviteUrl: string | undefined;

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

      return { error: { ...companyErrors, ...adminErrors } };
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
      .email({ message: "E-mail inválido" })
      .safeParse(payload.adminEmail);

    if (!companyParsed.success || !emailParsed.success) {
      return {
        error: {
          name: companyParsed.success ? undefined : companyParsed.error.flatten().fieldErrors.name,
          adminEmail: emailParsed.success ? undefined : ["E-mail inválido"],
        },
      };
    }

    await db.transaction(async (tx) => {
      const company = await createCompany(companyParsed.data, tx);
      await seedChartOfAccountsForCompany(company.id, tx);
      const token = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      const invitation = await createInvitation(
        {
          companyId: company.id,
          email: emailParsed.data.toLowerCase(),
          role: "admin",
          token,
          invitedByUserId: ctx.userId,
          expiresAt,
        },
        tx,
      );

      inviteUrl = `/invite/${invitation.token}`;
    });
  }

  revalidatePath("/platform/companies");
  return { success: true, inviteUrl };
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

  if ("error" in result && result.error) {
    return { error: "Dados inválidos. Verifique os campos preenchidos." };
  }

  return { success: true, inviteUrl: result.inviteUrl };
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
  const session = await requireAuthContext();

  if (session.kind === "platform") {
    return actAsCompanyAction({ companyId });
  }

  const membership = await getMembership(session.userId, companyId);
  if (!membership) {
    throw new ForbiddenError();
  }

  await updateSession({
    user: {
      activeCompanyId: companyId,
      companyRole: membership.role,
      isActingAs: false,
    },
  });

  revalidatePath("/dashboard");
  redirect("/dashboard");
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
