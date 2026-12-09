import "server-only";

import { and, desc, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";

import type { CrmLocationInput } from "@/schemas/crm-locations";
import { db, type DbTransaction } from "@/server/db";
import { crmLocations } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type CrmLocationRecord = typeof crmLocations.$inferSelect;

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listCrmLocationsByAccountId(
  accountId: string,
): Promise<CrmLocationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmLocations)
    .where(
      and(eq(crmLocations.companyId, ctx.companyId), eq(crmLocations.accountId, accountId)),
    )
    .orderBy(desc(crmLocations.isPrimary), desc(crmLocations.createdAt));
}

export async function listPrimaryCrmLocationsByAccountIds(
  accountIds: string[],
): Promise<CrmLocationRecord[]> {
  if (accountIds.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  return db
    .select()
    .from(crmLocations)
    .where(
      and(
        eq(crmLocations.companyId, ctx.companyId),
        inArray(crmLocations.accountId, accountIds),
      ),
    )
    .orderBy(desc(crmLocations.isPrimary), desc(crmLocations.createdAt));
}

export async function listCrmLocationsInBounds(params?: {
  minLat?: number;
  maxLat?: number;
  minLng?: number;
  maxLng?: number;
  onlyWithoutCoords?: boolean;
  limit?: number;
}): Promise<CrmLocationRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "crm:read")) {
    throw new ForbiddenError();
  }
  const conditions = [eq(crmLocations.companyId, ctx.companyId), eq(crmLocations.isPrimary, true)];

  if (params?.onlyWithoutCoords) {
    conditions.push(isNull(crmLocations.latitude));
  } else if (
    params?.minLat !== undefined &&
    params?.maxLat !== undefined &&
    params?.minLng !== undefined &&
    params?.maxLng !== undefined
  ) {
    conditions.push(
      isNotNull(crmLocations.latitude),
      isNotNull(crmLocations.longitude),
      gte(crmLocations.latitude, params.minLat),
      lte(crmLocations.latitude, params.maxLat),
      gte(crmLocations.longitude, params.minLng),
      lte(crmLocations.longitude, params.maxLng),
    );
  }

  return db
    .select()
    .from(crmLocations)
    .where(and(...conditions))
    .limit(params?.limit ?? 300);
}

export async function upsertPrimaryCrmLocationInternal(
  companyId: string,
  input: CrmLocationInput,
  tx?: DbTransaction,
): Promise<CrmLocationRecord> {
  const database = dbOrTx(tx);
  const existing = await database.query.crmLocations.findFirst({
    where: and(
      eq(crmLocations.companyId, companyId),
      eq(crmLocations.accountId, input.accountId),
      eq(crmLocations.isPrimary, true),
    ),
  });

  if (existing) {
    const [updated] = await database
      .update(crmLocations)
      .set({
        label: input.label,
        street: input.street ?? null,
        number: input.number ?? null,
        complement: input.complement ?? null,
        neighborhood: input.neighborhood ?? null,
        city: input.city ?? null,
        state: input.state ?? null,
        postalCode: input.postalCode ?? null,
        codMunicipioIbge: input.codMunicipioIbge ?? null,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        geocodeStatus: input.geocodeStatus,
        updatedAt: new Date(),
      })
      .where(eq(crmLocations.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await database
    .insert(crmLocations)
    .values({
      companyId,
      accountId: input.accountId,
      label: input.label,
      street: input.street ?? null,
      number: input.number ?? null,
      complement: input.complement ?? null,
      neighborhood: input.neighborhood ?? null,
      city: input.city ?? null,
      state: input.state ?? null,
      postalCode: input.postalCode ?? null,
      codMunicipioIbge: input.codMunicipioIbge ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      geocodeStatus: input.geocodeStatus,
      isPrimary: true,
    })
    .returning();
  return created;
}
