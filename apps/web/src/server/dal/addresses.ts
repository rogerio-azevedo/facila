import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import type { AddressInput } from "@/schemas/addresses";
import { db, type DbTransaction } from "@/server/db";
import { addresses } from "@/server/db/schema";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export type AddressRecord = typeof addresses.$inferSelect;

export type ClientPrimaryAddressSummary = {
  clientId: string;
  city: string;
  state: string;
  codMunicipioIbge: string | null;
};

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export async function listPrimaryAddressesByClientIds(
  clientIds: string[],
): Promise<ClientPrimaryAddressSummary[]> {
  if (clientIds.length === 0) {
    return [];
  }

  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const rows = await db
    .select({
      clientId: addresses.clientOwnerId,
      city: addresses.city,
      state: addresses.state,
      codMunicipioIbge: addresses.codMunicipioIbge,
    })
    .from(addresses)
    .where(
      and(
        eq(addresses.companyId, ctx.companyId),
        eq(addresses.ownerType, "client"),
        eq(addresses.isPrimary, true),
        inArray(addresses.clientOwnerId, clientIds),
      ),
    );

  return rows.flatMap((row) =>
    row.clientId
      ? [
          {
            clientId: row.clientId,
            city: row.city,
            state: row.state,
            codMunicipioIbge: row.codMunicipioIbge,
          },
        ]
      : [],
  );
}

export async function listAddressesByIds(ids: string[]): Promise<AddressRecord[]> {
  if (ids.length === 0) return [];
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:field")) {
    throw new ForbiddenError();
  }

  return db
    .select()
    .from(addresses)
    .where(and(eq(addresses.companyId, ctx.companyId), inArray(addresses.id, ids)));
}

export async function getAddressByIdInternal(
  id: string,
  companyId: string,
): Promise<AddressRecord | null> {
  const row = await db.query.addresses.findFirst({
    where: and(eq(addresses.id, id), eq(addresses.companyId, companyId)),
  });
  return row ?? null;
}

export async function getPrimaryAddressForClient(
  clientId: string,
): Promise<AddressRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.addresses.findFirst({
    where: and(
      eq(addresses.companyId, ctx.companyId),
      eq(addresses.ownerType, "client"),
      eq(addresses.clientOwnerId, clientId),
      eq(addresses.isPrimary, true),
    ),
  });

  return row ?? null;
}

type CreateAddressParams = AddressInput & {
  clientOwnerId: string;
};

export async function createAddress(
  input: CreateAddressParams,
  tx?: DbTransaction,
): Promise<AddressRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(addresses)
    .values({
      companyId: ctx.companyId,
      ownerType: "client",
      clientOwnerId: input.clientOwnerId,
      type: input.type,
      isPrimary: true,
      street: input.street,
      number: input.number,
      complement: input.complement,
      neighborhood: input.neighborhood,
      city: input.city,
      state: input.state,
      country: input.country,
      postalCode: input.postalCode,
      codMunicipioIbge: input.codMunicipioIbge,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    })
    .returning();

  return row;
}

export async function upsertPrimaryAddressForClient(
  clientId: string,
  input: AddressInput,
  tx?: DbTransaction,
): Promise<AddressRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const existing = await database.query.addresses.findFirst({
    where: and(
      eq(addresses.companyId, ctx.companyId),
      eq(addresses.ownerType, "client"),
      eq(addresses.clientOwnerId, clientId),
      eq(addresses.isPrimary, true),
    ),
  });

  if (existing) {
    const [row] = await database
      .update(addresses)
      .set({
        street: input.street,
        number: input.number,
        complement: input.complement,
        neighborhood: input.neighborhood,
        city: input.city,
        state: input.state,
        country: input.country,
        postalCode: input.postalCode,
        codMunicipioIbge: input.codMunicipioIbge,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        type: input.type,
        updatedAt: new Date(),
      })
      .where(eq(addresses.id, existing.id))
      .returning();

    return row!;
  }

  return createAddress({ ...input, clientOwnerId: clientId }, tx);
}

export async function updatePrimaryAddressCoordinatesForClient(
  clientId: string,
  coords: { latitude: number; longitude: number },
  tx?: DbTransaction,
): Promise<AddressRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "clients:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);
  const [row] = await database
    .update(addresses)
    .set({
      latitude: coords.latitude,
      longitude: coords.longitude,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(addresses.companyId, ctx.companyId),
        eq(addresses.ownerType, "client"),
        eq(addresses.clientOwnerId, clientId),
        eq(addresses.isPrimary, true),
      ),
    )
    .returning();

  return row ?? null;
}

type CreateIssuerAddressParams = AddressInput & {
  issuerOwnerId: string;
};

export async function createIssuerAddress(
  input: CreateIssuerAddressParams,
  tx?: DbTransaction,
): Promise<AddressRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const [row] = await database
    .insert(addresses)
    .values({
      companyId: ctx.companyId,
      ownerType: "issuer",
      issuerOwnerId: input.issuerOwnerId,
      type: input.type,
      isPrimary: true,
      street: input.street,
      number: input.number,
      complement: input.complement,
      neighborhood: input.neighborhood,
      city: input.city,
      state: input.state,
      country: input.country,
      postalCode: input.postalCode,
      codMunicipioIbge: input.codMunicipioIbge,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
    })
    .returning();

  return row;
}

export async function getPrimaryAddressForIssuer(
  issuerId: string,
): Promise<AddressRecord | null> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:read")) {
    throw new ForbiddenError();
  }

  const row = await db.query.addresses.findFirst({
    where: and(
      eq(addresses.companyId, ctx.companyId),
      eq(addresses.ownerType, "issuer"),
      eq(addresses.issuerOwnerId, issuerId),
      eq(addresses.isPrimary, true),
    ),
  });

  return row ?? null;
}

export async function upsertPrimaryAddressForIssuer(
  issuerId: string,
  input: AddressInput,
  tx?: DbTransaction,
): Promise<AddressRecord> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "issuers:manage")) {
    throw new ForbiddenError();
  }

  const database = dbOrTx(tx);

  const existing = await database.query.addresses.findFirst({
    where: and(
      eq(addresses.companyId, ctx.companyId),
      eq(addresses.ownerType, "issuer"),
      eq(addresses.issuerOwnerId, issuerId),
      eq(addresses.isPrimary, true),
    ),
  });

  if (existing) {
    const [row] = await database
      .update(addresses)
      .set({
        street: input.street,
        number: input.number,
        complement: input.complement,
        neighborhood: input.neighborhood,
        city: input.city,
        state: input.state,
        country: input.country,
        postalCode: input.postalCode,
        codMunicipioIbge: input.codMunicipioIbge,
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        type: input.type,
        updatedAt: new Date(),
      })
      .where(eq(addresses.id, existing.id))
      .returning();

    return row!;
  }

  return createIssuerAddress({ ...input, issuerOwnerId: issuerId }, tx);
}

export async function listAddressesByIdsInternal(
  addressIds: string[],
  companyId: string,
  tx?: DbTransaction,
): Promise<AddressRecord[]> {
  if (addressIds.length === 0) return [];
  return dbOrTx(tx)
    .select()
    .from(addresses)
    .where(and(eq(addresses.companyId, companyId), inArray(addresses.id, addressIds)));
}

export async function getPrimaryAddressForClientInternal(
  clientId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<AddressRecord | null> {
  const row = await dbOrTx(tx).query.addresses.findFirst({
    where: and(
      eq(addresses.companyId, companyId),
      eq(addresses.ownerType, "client"),
      eq(addresses.clientOwnerId, clientId),
      eq(addresses.isPrimary, true),
    ),
  });
  return row ?? null;
}
