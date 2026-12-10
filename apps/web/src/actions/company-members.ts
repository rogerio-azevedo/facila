"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/server/auth";
import {
  listCompanyAccessEvents,
  type CompanyAccessEventItem,
} from "@/server/dal/company-access-events";
import {
  listInvitationSummariesByCompanyId,
  type CompanyInvitationListItem,
} from "@/server/dal/company-invitations";
import {
  listMembersWithUsers,
  type CompanyMemberWithUser,
} from "@/server/dal/company-members";
import { ForbiddenError, requireAuthContext } from "@/server/dal/context";
import { can } from "@/server/policies";
import {
  reactivateCompanyMemberService,
  removeCompanyMemberService,
  suspendCompanyMemberService,
  updateCompanyMemberOperationalService,
  updateCompanyMemberRoleService,
} from "@/server/users/member-access-service";

export type CompanyMemberActionState = {
  success?: boolean;
  error?: string;
  code?: string;
};

/**
 * Carrega membros e — exclusivamente quando autorizado — convites (DTO mínimo sem tokens)
 * e trilha de auditoria. `hourlyCost` já é omitido pela DAL para quem não tem `company-members:manage`.
 */
export async function getCompanyMembersAndInvitationsAction(companyId: string): Promise<{
  members: CompanyMemberWithUser[];
  invitations: CompanyInvitationListItem[];
  auditEvents: CompanyAccessEventItem[];
  canManageMembers: boolean;
  canManageInvitations: boolean;
}> {
  const ctx = await requireAuthContext();
  if (ctx.kind === "company" && ctx.companyId !== companyId) {
    throw new ForbiddenError();
  }
  if (!can(ctx, "company-members:read")) {
    throw new ForbiddenError();
  }

  const canManageMembers = can(ctx, "company-members:manage");
  const canManageInvitations = can(ctx, "company-invitations:manage");

  const [members, invitations, auditEvents] = await Promise.all([
    listMembersWithUsers(companyId),
    canManageInvitations ? listInvitationSummariesByCompanyId(companyId) : Promise.resolve([]),
    canManageMembers ? listCompanyAccessEvents(companyId, 40) : Promise.resolve([]),
  ]);

  return {
    members,
    invitations,
    auditEvents,
    canManageMembers,
    canManageInvitations,
  };
}

export async function updateCompanyMemberRoleAction(
  input: unknown,
): Promise<CompanyMemberActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await updateCompanyMemberRoleService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  return { success: true };
}

export async function updateCompanyMemberOperationalAction(
  input: unknown,
): Promise<CompanyMemberActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await updateCompanyMemberOperationalService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  return { success: true };
}

export async function suspendCompanyMemberAction(
  input: unknown,
): Promise<CompanyMemberActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await suspendCompanyMemberService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  revalidatePath("/crm");
  revalidatePath("/service-orders");
  return { success: true };
}

export async function reactivateCompanyMemberAction(
  input: unknown,
): Promise<CompanyMemberActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await reactivateCompanyMemberService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  revalidatePath("/crm");
  revalidatePath("/service-orders");
  return { success: true };
}

export async function removeCompanyMemberAction(
  input: unknown,
): Promise<CompanyMemberActionState> {
  const [ctx, session] = await Promise.all([requireAuthContext(), auth()]);
  const actorLabel = session?.user?.name ?? session?.user?.email ?? null;
  const res = await removeCompanyMemberService(ctx, input, actorLabel);
  if (!res.success) {
    return { error: res.error, code: res.code };
  }

  revalidatePath("/users");
  revalidatePath("/platform/companies");
  revalidatePath("/crm");
  revalidatePath("/service-orders");
  return { success: true };
}
