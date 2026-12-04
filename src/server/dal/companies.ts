import "server-only";

import { eq } from "drizzle-orm";

import type {
  CompanyNameInput,
  CompanyProfileInput,
  PlatformCreateCompanyInput,
  PlatformUpdateCompanyInput,
} from "@/schemas/companies";
import { slugify } from "@/lib/slugify";
import { db, type DbTransaction } from "@/server/db";
import { companies } from "@/server/db/schema";
import {
  ForbiddenError,
  requireCompanyContext,
  requirePlatformContext,
} from "@/server/dal/context";
import { can } from "@/server/policies";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

async function resolveUniqueSlug(name: string, tx?: DbTransaction) {
  let slug = slugify(name) || "empresa";
  const existingSlug = await dbOrTx(tx).query.companies.findFirst({
    where: eq(companies.slug, slug),
  });

  if (existingSlug) {
    slug = `${slug}-${crypto.randomUUID().slice(0, 8)}`;
  }

  return slug;
}

export async function createCompany(
  input: CompanyNameInput & Partial<Omit<PlatformCreateCompanyInput, "name">>,
  tx?: DbTransaction,
) {
  const slug = await resolveUniqueSlug(input.name, tx);

  const [company] = await dbOrTx(tx)
    .insert(companies)
    .values({
      name: input.name,
      slug,
      legalName: input.legalName ?? null,
      document: input.document ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      logoUrl: input.logoUrl ?? null,
    })
    .returning();

  return company!;
}

export async function listAllCompanies() {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  return db.query.companies.findMany({
    orderBy: (table, { desc }) => [desc(table.createdAt)],
  });
}

export async function getCompanyById(companyId: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companies.findFirst({
    where: eq(companies.id, companyId),
  });
}

export async function findCompanyBySlug(slug: string, tx?: DbTransaction) {
  return dbOrTx(tx).query.companies.findFirst({
    where: eq(companies.slug, slug.trim().toLowerCase()),
  });
}

export async function updateActiveCompanyProfile(
  input: CompanyProfileInput,
  tx?: DbTransaction,
) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "companies:manage")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(companies)
    .set({
      name: input.name,
      legalName: input.legalName,
      document: input.document,
      email: input.email,
      phone: input.phone,
      logoUrl: input.logoUrl,
      updatedAt: new Date(),
    })
    .where(eq(companies.id, ctx.companyId))
    .returning();

  return updated ?? null;
}

export async function updateCompanyByPlatform(
  companyId: string,
  input: PlatformUpdateCompanyInput,
  tx?: DbTransaction,
) {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const [updated] = await dbOrTx(tx)
    .update(companies)
    .set({
      name: input.name,
      slug: input.slug,
      legalName: input.legalName,
      document: input.document,
      email: input.email,
      phone: input.phone,
      logoUrl: input.logoUrl,
      updatedAt: new Date(),
    })
    .where(eq(companies.id, companyId))
    .returning();

  return updated ?? null;
}

export async function deleteCompanyByPlatform(companyId: string, tx?: DbTransaction) {
  const ctx = await requirePlatformContext();
  if (!can(ctx, "platform:companies")) {
    throw new ForbiddenError();
  }

  const [deleted] = await dbOrTx(tx)
    .delete(companies)
    .where(eq(companies.id, companyId))
    .returning();

  return deleted ?? null;
}

export function isDuplicateCompanySlugError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const directCode = "code" in error ? (error as { code?: unknown }).code : undefined;
  const cause = "cause" in error ? (error as { cause?: unknown }).cause : undefined;
  const causeCode =
    typeof cause === "object" && cause !== null && "code" in cause
      ? (cause as { code?: unknown }).code
      : undefined;

  return directCode === "23505" || causeCode === "23505";
}
