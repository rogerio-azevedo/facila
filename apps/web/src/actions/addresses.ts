"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { addressSchema } from "@/schemas/addresses";
import {
  getPrimaryAddressForClient,
  updatePrimaryAddressCoordinatesForClient,
  upsertPrimaryAddressForClient,
} from "@/server/dal/addresses";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { geocodeBrazilianAddress } from "@/server/maps/geocode-address";
import { can } from "@/server/policies";

const uuidSchema = z.string().uuid();

/**
 * Mutação isolada de endereço primário de um client.
 * Reservado para fluxos futuros (ex.: editar só endereço).
 * O CRUD atual usa createClientWithAddressAction / updateClientWithAddressAction.
 */
export async function updatePrimaryAddressForClientAction(
  clientId: string,
  input: unknown,
): Promise<{ error?: string; success?: boolean }> {
  const parsed = addressSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Dados de endereço inválidos" };
  }

  await upsertPrimaryAddressForClient(clientId, parsed.data);
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/clients");
  revalidatePath("/maps");
  return { success: true };
}

/**
 * Geocodifica automaticamente o endereço principal já cadastrado de um cliente do ERP
 * (enviando apenas logradouro/número/bairro/cidade/UF/CEP, sem dados pessoais).
 */
export async function geocodeClientPrimaryAddressAction(
  clientId: string,
): Promise<
  | { success: true; latitude: number; longitude: number }
  | { success: false; error: string }
> {
  const parsedId = uuidSchema.safeParse(clientId);
  if (!parsedId.success) {
    return { success: false, error: "Cliente inválido." };
  }

  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "clients:manage")) {
      throw new ForbiddenError();
    }
  } catch (error) {
    if (error instanceof AuthError) {
      return { success: false, error: "Sua sessão expirou. Faça login novamente." };
    }
    if (error instanceof ForbiddenError) {
      return { success: false, error: "Você não tem permissão para atualizar endereços de clientes." };
    }
    throw error;
  }

  const address = await getPrimaryAddressForClient(parsedId.data);
  if (!address) {
    return { success: false, error: "Cliente não possui endereço principal cadastrado." };
  }

  const geocoded = await geocodeBrazilianAddress(
    {
      street: address.street,
      number: address.number,
      neighborhood: address.neighborhood,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
    },
    { timeoutMs: 8000 },
  );

  if (geocoded.status === "unconfigured") {
    return { success: false, error: "Geocodificação automática não configurada (HERE_API_KEY)." };
  }
  if (geocoded.status === "incomplete") {
    return { success: false, error: "Endereço incompleto para geocodificação automática." };
  }
  if (geocoded.status === "not_found") {
    return {
      success: false,
      error: "Endereço não encontrado automaticamente. Ajuste no cadastro do cliente.",
    };
  }
  if (geocoded.status === "error") {
    return { success: false, error: "Não foi possível localizar o endereço agora." };
  }

  const updated = await updatePrimaryAddressCoordinatesForClient(parsedId.data, {
    latitude: geocoded.lat,
    longitude: geocoded.lng,
  });
  if (!updated) {
    return { success: false, error: "Não foi possível salvar as coordenadas do cliente." };
  }

  revalidatePath(`/clients/${parsedId.data}`);
  revalidatePath("/clients");
  revalidatePath("/crm");
  revalidatePath("/maps");

  return { success: true, latitude: geocoded.lat, longitude: geocoded.lng };
}
