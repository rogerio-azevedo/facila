"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { addressSchema, type AddressInput } from "@/schemas/addresses";
import { issuerServiceProfileSchema } from "@/schemas/issuer-service-profiles";
import {
  issuerProxyConfigSchema,
  issuerSchema,
  issuerUpdateSchema,
  type IssuerFormState,
} from "@/schemas/issuers";
import {
  createIssuerAddress,
  upsertPrimaryAddressForIssuer,
} from "@/server/dal/addresses";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { createIssuerServiceProfile } from "@/server/dal/issuer-service-profiles";
import {
  createIssuer,
  ensureIssuerCnae,
  isDuplicateIssuerCnpjError,
  updateIssuer,
  updateIssuerProxyConfig,
} from "@/server/dal/issuers";
import { getProxyCertificateById } from "@/server/dal/proxy-certificates";
import { db } from "@/server/db";
import { geocodeBrazilianAddress } from "@/server/maps/geocode-address";
import {
  verifyIssuerProxyReadiness,
  type VerifyIssuerProxyResult,
} from "@/server/nfse/verify-issuer-proxy";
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

const PROXY_ERROR_MESSAGES: Record<string, string> = {
  "proxy-self-reference": "Um emissor não pode ser procurador de si mesmo.",
  "proxy-issuer-not-found": "Emissor procurador não encontrado nesta empresa.",
  "proxy-certificate-not-found": "Certificado procurador não encontrado nesta empresa.",
  "proxy-certificate-inactive": "O certificado procurador selecionado está inativo.",
  "proxy-issuer-required": "Selecione o procurador (dono do certificado A1).",
  "proxy-ambiguous-target": "Selecione apenas um procurador (emissor ou certificado A1).",
  "proxy-chain-not-allowed":
    "Procuração em cadeia não é permitida. Escolha um emissor que possua certificado digital A1 próprio.",
  "issuer-has-delegated-dependents":
    "Este emissor atua como procurador de outros emissores. Desvincule os emissores delegados antes de alterar o modo de certificado.",
  "platform-proxy-not-configured":
    "O modo de procuração institucional da plataforma ainda não está ativo.",
};

export async function createIssuerWithAddressAction(input: unknown): Promise<IssuerFormState> {
  const payload = input as {
    issuer?: unknown;
    address?: unknown;
    serviceProfiles?: unknown;
  };
  const issuerParsed = issuerSchema.safeParse(payload.issuer);
  const addressParsed = addressSchema.safeParse({
    ...(payload.address as object),
    ownerType: "issuer",
  });
  const serviceProfilesParsed = Array.isArray(payload.serviceProfiles)
    ? payload.serviceProfiles.map((item) => issuerServiceProfileSchema.safeParse(item))
    : [];

  if (!issuerParsed.success || !addressParsed.success) {
    return {
      errors: {
        issuer: issuerParsed.success ? undefined : issuerParsed.error.flatten().fieldErrors,
        address: addressParsed.success ? undefined : addressParsed.error.flatten().fieldErrors,
      },
    };
  }

  const invalidProfile = serviceProfilesParsed.find((item) => !item.success);
  if (invalidProfile && !invalidProfile.success) {
    return {
      errors: {
        form: [invalidProfile.error.issues[0]?.message ?? "Tributação inválida"],
      },
    };
  }

  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:manage")) {
      throw new ForbiddenError();
    }

    if (
      issuerParsed.data.certificateMode === "delegated_issuer" &&
      issuerParsed.data.proxyCertificateId
    ) {
      const proxyCert = await getProxyCertificateById(issuerParsed.data.proxyCertificateId);
      if (!proxyCert) {
        throw new Error("proxy-certificate-not-found");
      }
      if (proxyCert.status !== "active") {
        throw new Error("proxy-certificate-inactive");
      }
    }

    const resolvedAddress = await enrichAddressCoordinatesBestEffort(addressParsed.data);

    const issuer = await db.transaction(async (tx) => {
      const created = await createIssuer(issuerParsed.data, tx);
      await createIssuerAddress(
        { ...resolvedAddress, issuerOwnerId: created.id },
        tx,
      );

      for (const profile of serviceProfilesParsed) {
        if (profile.success) {
          const createdProfile = await createIssuerServiceProfile(created.id, profile.data, tx);
          await ensureIssuerCnae(created.id, createdProfile.cnaeCode, {
            isPrimary: createdProfile.isDefault,
          }, tx);
        }
      }

      return created;
    });

    revalidatePath("/issuers");
    revalidatePath("/maps");
    redirect(`/issuers/${issuer.id}`);
  } catch (error) {
    if (isDuplicateIssuerCnpjError(error)) {
      return {
        errors: {
          issuer: { cnpj: ["CNPJ já cadastrado para esta empresa"] },
        },
      };
    }
    if (error instanceof Error && PROXY_ERROR_MESSAGES[error.message]) {
      return {
        errors: {
          issuer: { proxyIssuerId: [PROXY_ERROR_MESSAGES[error.message]!] },
        },
      };
    }
    throw error;
  }
}

export async function updateIssuerWithAddressAction(
  issuerId: string,
  input: unknown,
): Promise<IssuerFormState> {
  const payload = input as { issuer?: unknown; address?: unknown };
  const issuerParsed = issuerUpdateSchema.safeParse(payload.issuer);
  const addressParsed = addressSchema.safeParse({
    ...(payload.address as object),
    ownerType: "issuer",
  });

  if (!issuerParsed.success || !addressParsed.success) {
    return {
      errors: {
        issuer: issuerParsed.success ? undefined : issuerParsed.error.flatten().fieldErrors,
        address: addressParsed.success ? undefined : addressParsed.error.flatten().fieldErrors,
      },
    };
  }

  let resolvedAddress = addressParsed.data;

  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:manage")) {
      throw new ForbiddenError();
    }

    resolvedAddress = await enrichAddressCoordinatesBestEffort(addressParsed.data);

    const updated = await db.transaction(async (tx) => {
      const row = await updateIssuer(issuerId, issuerParsed.data, tx);
      if (!row) {
        throw new Error("not-found");
      }
      await upsertPrimaryAddressForIssuer(issuerId, resolvedAddress, tx);
      return row;
    });

    if (!updated) {
      return { errors: { form: ["Emissor não encontrado"] } };
    }
  } catch (error) {
    if (error instanceof Error && error.message === "not-found") {
      return { errors: { form: ["Emissor não encontrado"] } };
    }
    if (isDuplicateIssuerCnpjError(error)) {
      return {
        errors: {
          issuer: { cnpj: ["CNPJ já cadastrado para esta empresa"] },
        },
      };
    }
    if (error instanceof Error && PROXY_ERROR_MESSAGES[error.message]) {
      return {
        errors: {
          issuer: { proxyIssuerId: [PROXY_ERROR_MESSAGES[error.message]!] },
        },
      };
    }
    throw error;
  }

  revalidatePath("/issuers");
  revalidatePath("/maps");
  revalidatePath(`/issuers/${issuerId}`);
  return {
    success: true,
    coordinates:
      typeof resolvedAddress.latitude === "number" && typeof resolvedAddress.longitude === "number"
        ? { latitude: resolvedAddress.latitude, longitude: resolvedAddress.longitude }
        : null,
  };
}

export async function setIssuerEnvironmentAction(
  issuerId: string,
  environment: "homologacao" | "producao",
) {
  const { updateIssuerEnvironment } = await import("@/server/dal/issuers");
  await updateIssuerEnvironment(issuerId, environment);
  revalidatePath(`/issuers/${issuerId}`);
  revalidatePath("/issuers");
}

export async function updateIssuerProxyConfigAction(
  issuerId: string,
  input: unknown,
): Promise<{ success?: boolean; message?: string }> {
  const parsed = issuerProxyConfigSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Configuração de procuração inválida.";
    return { message: firstIssue };
  }

  try {
    if (
      parsed.data.certificateMode === "delegated_issuer" &&
      parsed.data.proxyCertificateId
    ) {
      const proxyCert = await getProxyCertificateById(parsed.data.proxyCertificateId);
      if (!proxyCert) {
        throw new Error("proxy-certificate-not-found");
      }
      if (proxyCert.status !== "active") {
        throw new Error("proxy-certificate-inactive");
      }
    }

    const updated = await updateIssuerProxyConfig(issuerId, parsed.data);
    if (!updated) {
      return { message: "Emissor não encontrado." };
    }

    revalidatePath("/issuers");
    revalidatePath(`/issuers/${issuerId}`);
    if (parsed.data.proxyIssuerId) {
      revalidatePath(`/issuers/${parsed.data.proxyIssuerId}`);
    }

    return { success: true };
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return {
        message: "Apenas administradores podem alterar o modo de certificado ou procuração.",
      };
    }
    if (error instanceof Error) {
      return { message: PROXY_ERROR_MESSAGES[error.message] ?? error.message };
    }
    throw error;
  }
}

export async function verifyIssuerProxyReadinessAction(
  issuerId: string,
): Promise<VerifyIssuerProxyResult> {
  try {
    return await verifyIssuerProxyReadiness(issuerId);
  } catch (error) {
    return {
      ok: false,
      mtlsConnected: false,
      hasAddress: false,
      hasServiceProfile: false,
      proxyStatusActive: false,
      checks: [],
      message:
        error instanceof ForbiddenError
          ? "Sem permissão para validar a configuração deste emissor."
          : error instanceof Error
            ? error.message
            : "Falha ao validar a configuração do emissor.",
    };
  }
}
