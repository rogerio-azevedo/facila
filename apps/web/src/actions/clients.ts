"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { addressSchema, type AddressInput } from "@/schemas/addresses";
import { clientSchema, type ClientFormState } from "@/schemas/clients";
import { createAddress, upsertPrimaryAddressForClient } from "@/server/dal/addresses";
import {
  createClient,
  isDuplicateClientDocumentError,
  updateClient,
} from "@/server/dal/clients";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { db } from "@/server/db";
import { extractPgError, isPgForeignKeyViolation } from "@/server/db/pg-errors";
import { geocodeBrazilianAddress } from "@/server/maps/geocode-address";
import { can } from "@/server/policies";

async function enrichAddressCoordinatesBestEffort(address: AddressInput): Promise<AddressInput> {
  if (typeof address.latitude === "number" && typeof address.longitude === "number") {
    return address;
  }

  const geocoded = await geocodeBrazilianAddress(address, { timeoutMs: 4000 });
  if (geocoded.status === "ok") {
    return {
      ...address,
      latitude: geocoded.lat,
      longitude: geocoded.lng,
    };
  }

  return {
    ...address,
    latitude: undefined,
    longitude: undefined,
  };
}

function mapClientMutationError(
  error: unknown,
  mode: "create" | "update",
): ClientFormState {
  if (error instanceof AuthError) {
    return {
      errors: {
        form: ["Sua sessão expirou. Faça login novamente e tente salvar de novo."],
      },
    };
  }

  if (error instanceof ForbiddenError) {
    return {
      errors: {
        form: ["Você não tem permissão para cadastrar ou editar clientes."],
      },
    };
  }

  if (isDuplicateClientDocumentError(error)) {
    return {
      errors: {
        client: {
          document: [
            "Já existe um cliente cadastrado com este CPF/CNPJ nesta empresa (verifique também clientes sem contrato ativo ou arquivados).",
          ],
        },
        form: ["Documento já cadastrado para esta empresa."],
      },
    };
  }

  if (isPgForeignKeyViolation(error)) {
    return {
      errors: {
        form: [
          "O emissor ou a conta bancária selecionada não está mais disponível. Atualize a página e tente novamente.",
        ],
      },
    };
  }

  console.error(`[clients] ${mode}ClientWithAddressAction failed:`, error);
  const pgCode = extractPgError(error)?.code;
  const codeHint = pgCode ? ` (código PG ${pgCode})` : "";
  return {
    errors: {
      form: [
        mode === "create"
          ? `Não foi possível cadastrar o cliente devido a um erro interno${codeHint}. Tente novamente ou atualize a página.`
          : `Não foi possível atualizar o cliente devido a um erro interno${codeHint}. Tente novamente ou atualize a página.`,
      ],
    },
  };
}

export async function createClientWithAddressAction(input: unknown): Promise<ClientFormState> {
  const payload = (input && typeof input === "object" ? input : {}) as {
    client?: unknown;
    address?: unknown;
  };
  const clientParsed = clientSchema.safeParse(payload.client);
  const addressParsed = addressSchema.safeParse(payload.address);

  if (!clientParsed.success || !addressParsed.success) {
    return {
      errors: {
        client: clientParsed.success ? undefined : clientParsed.error.flatten().fieldErrors,
        address: addressParsed.success ? undefined : addressParsed.error.flatten().fieldErrors,
      },
    };
  }

  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "clients:manage")) {
      throw new ForbiddenError();
    }

    const resolvedAddress = await enrichAddressCoordinatesBestEffort(addressParsed.data);

    await db.transaction(async (tx) => {
      const client = await createClient(clientParsed.data, tx);
      await createAddress(
        { ...resolvedAddress, clientOwnerId: client.id },
        tx,
      );
    });
  } catch (error) {
    return mapClientMutationError(error, "create");
  }

  revalidatePath("/clients");
  revalidatePath("/maps");
  redirect("/clients");
}

export async function updateClientWithAddressAction(
  clientId: string,
  input: unknown,
): Promise<ClientFormState> {
  const payload = (input && typeof input === "object" ? input : {}) as {
    client?: unknown;
    address?: unknown;
  };
  const clientParsed = clientSchema.safeParse(payload.client);
  const addressParsed = addressSchema.safeParse(payload.address);

  if (!clientParsed.success || !addressParsed.success) {
    return {
      errors: {
        client: clientParsed.success ? undefined : clientParsed.error.flatten().fieldErrors,
        address: addressParsed.success ? undefined : addressParsed.error.flatten().fieldErrors,
      },
    };
  }

  let resolvedAddress = addressParsed.data;

  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "clients:manage")) {
      throw new ForbiddenError();
    }

    resolvedAddress = await enrichAddressCoordinatesBestEffort(addressParsed.data);

    await db.transaction(async (tx) => {
      const updated = await updateClient(clientId, clientParsed.data, tx);
      if (!updated) {
        throw new Error("not-found");
      }
      await upsertPrimaryAddressForClient(clientId, resolvedAddress, tx);
    });
  } catch (error) {
    if (error instanceof Error && error.message === "not-found") {
      return { errors: { form: ["Cliente não encontrado"] } };
    }
    return mapClientMutationError(error, "update");
  }

  revalidatePath("/clients");
  revalidatePath("/maps");
  revalidatePath(`/clients/${clientId}`);
  return {
    success: true,
    coordinates:
      typeof resolvedAddress.latitude === "number" && typeof resolvedAddress.longitude === "number"
        ? { latitude: resolvedAddress.latitude, longitude: resolvedAddress.longitude }
        : null,
  };
}
