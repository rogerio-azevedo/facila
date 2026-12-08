"use server";

import { revalidatePath } from "next/cache";

import {
  issuerServiceProfileSchema,
  type IssuerServiceProfileFormState,
} from "@/schemas/issuer-service-profiles";
import {
  createIssuerServiceProfile,
  deleteIssuerServiceProfile,
  getIssuerServiceProfileById,
  listIssuerServiceProfiles,
  setDefaultIssuerServiceProfile,
  updateIssuerServiceProfile,
} from "@/server/dal/issuer-service-profiles";
import { ensureIssuerCnae, getIssuerById } from "@/server/dal/issuers";
import { db } from "@/server/db";
import {
  consultarCadastroMunicipalIssuer,
} from "@/server/nfse/consultar-cadastro-municipal";
import type { ConsultarCadastroMunicipalResult } from "@/schemas/municipal-cadastro";

export type { ConsultarCadastroMunicipalResult, MunicipalCadastroActivity } from "@/schemas/municipal-cadastro";

export async function consultarCadastroMunicipalAction(
  issuerId: string,
): Promise<ConsultarCadastroMunicipalResult> {
  return consultarCadastroMunicipalIssuer(issuerId);
}

export async function saveIssuerServiceProfileAction(
  issuerId: string,
  profileId: string | null,
  input: unknown,
): Promise<IssuerServiceProfileFormState> {
  const parsed = issuerServiceProfileSchema.safeParse(input);

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const issuer = await getIssuerById(issuerId);
  if (!issuer) {
    return { message: "Emissor não encontrado" };
  }

  if (issuer.opSimpNac === "3" && parsed.data.pTotTribSn === undefined) {
    return {
      errors: {
        pTotTribSn: ["Obrigatório para emissores ME/EPP (pTotTribSN — erro E0712)"],
      },
    };
  }

  if (profileId) {
    const updated = await updateIssuerServiceProfile(profileId, parsed.data);
    if (!updated) {
      return { message: "Perfil fiscal não encontrado" };
    }

    await ensureIssuerCnae(updated.issuerId, updated.cnaeCode, {
      isPrimary: updated.isDefault,
    });
  } else {
    const created = await createIssuerServiceProfile(issuerId, parsed.data);
    await ensureIssuerCnae(created.issuerId, created.cnaeCode, {
      isPrimary: created.isDefault,
    });
  }

  revalidatePath(`/issuers/${issuerId}`);
  return { success: true };
}

export async function deleteIssuerServiceProfileAction(issuerId: string, profileId: string) {
  await deleteIssuerServiceProfile(profileId);
  revalidatePath(`/issuers/${issuerId}`);
}

export async function setDefaultIssuerServiceProfileAction(issuerId: string, profileId: string) {
  const updated = await setDefaultIssuerServiceProfile(issuerId, profileId);
  if (updated) {
    const profile = await getIssuerServiceProfileById(profileId);
    if (profile) {
      await ensureIssuerCnae(profile.issuerId, profile.cnaeCode, { isPrimary: true });
    }
  }
  revalidatePath(`/issuers/${issuerId}`);
}

export async function cloneIssuerServiceProfilesAction(
  targetIssuerId: string,
  sourceIssuerId: string,
): Promise<{ success?: boolean; clonedCount?: number; message?: string }> {
  if (!sourceIssuerId || targetIssuerId === sourceIssuerId) {
    return { message: "Selecione outro emissor válido como origem." };
  }

  const [targetIssuer, sourceIssuer] = await Promise.all([
    getIssuerById(targetIssuerId),
    getIssuerById(sourceIssuerId),
  ]);

  if (!targetIssuer || !sourceIssuer) {
    return { message: "Emissor de origem ou destino não encontrado." };
  }

  const [sourceProfiles, existingTargetProfiles] = await Promise.all([
    listIssuerServiceProfiles(sourceIssuerId),
    listIssuerServiceProfiles(targetIssuerId),
  ]);

  if (sourceProfiles.length === 0) {
    return { message: "O emissor de origem não possui tributações cadastradas." };
  }

  const existingKeys = new Set(
    existingTargetProfiles.map((p) => `${p.cnaeCode}:${p.nationalServiceCode}`),
  );
  const toClone = sourceProfiles.filter(
    (p) => !existingKeys.has(`${p.cnaeCode}:${p.nationalServiceCode}`),
  );

  if (toClone.length === 0) {
    return {
      success: true,
      clonedCount: 0,
      message: "Todas as tributações do emissor selecionado já existem aqui.",
    };
  }

  const isTargetMei = targetIssuer.opSimpNac === "2";
  const hasExistingDefault = existingTargetProfiles.some((p) => p.isDefault);

  await db.transaction(async (tx) => {
    for (let index = 0; index < toClone.length; index += 1) {
      const src = toClone[index]!;
      const shouldBeDefault =
        !hasExistingDefault && (src.isDefault || index === 0);

      const created = await createIssuerServiceProfile(
        targetIssuerId,
        {
          name: src.name,
          description: src.description ?? undefined,
          defaultDescription: src.defaultDescription ?? undefined,
          defaultCategoryId: src.defaultCategoryId ?? undefined,
          cnaeCode: src.cnaeCode,
          nationalServiceCode: src.nationalServiceCode,
          issRate: isTargetMei ? 0 : Number(src.issRate),
          issRetained: isTargetMei ? false : src.issRetained,
          tribIssqn: src.tribIssqn as "1" | "2" | "3" | "4",
          issqnCst: src.issqnCst || src.ibsCbsCst || "000",
          ibsCbsCst: (src.ibsCbsCst || "000") as "000" | "200" | "410" | "510" | "550",
          municipalTaxCode: isTargetMei ? undefined : src.municipalTaxCode ?? undefined,
          nbsCode: src.nbsCode ?? undefined,
          pTotTribSn:
            targetIssuer.opSimpNac === "3" && src.pTotTribSn !== null
              ? Number(src.pTotTribSn)
              : undefined,
          pTotTribFed:
            targetIssuer.opSimpNac === "1" && src.pTotTribFed !== null
              ? Number(src.pTotTribFed)
              : undefined,
          pTotTribEst:
            targetIssuer.opSimpNac === "1" && src.pTotTribEst !== null
              ? Number(src.pTotTribEst)
              : undefined,
          pTotTribMun:
            targetIssuer.opSimpNac === "1" && src.pTotTribMun !== null
              ? Number(src.pTotTribMun)
              : undefined,
          irrfRetained: isTargetMei ? false : src.irrfRetained,
          irrfRate: !isTargetMei && src.irrfRate !== null ? Number(src.irrfRate) : undefined,
          csrfRetained: isTargetMei ? false : src.csrfRetained,
          pisRetainedRate:
            !isTargetMei && src.pisRetainedRate !== null
              ? Number(src.pisRetainedRate)
              : undefined,
          cofinsRetainedRate:
            !isTargetMei && src.cofinsRetainedRate !== null
              ? Number(src.cofinsRetainedRate)
              : undefined,
          csllRetainedRate:
            !isTargetMei && src.csllRetainedRate !== null
              ? Number(src.csllRetainedRate)
              : undefined,
          inssRetained: isTargetMei ? false : src.inssRetained,
          inssRate: !isTargetMei && src.inssRate !== null ? Number(src.inssRate) : undefined,
          pisCofinsCst: src.pisCofinsCst as "00" | "01" | "04" | "06" | "07" | "08" | "09",
          emitOwnPisCofins: targetIssuer.opSimpNac === "1" ? src.emitOwnPisCofins : false,
          cClassTrib: src.cClassTrib ?? undefined,
          cIndOp: src.cIndOp ?? undefined,
          cCredPres: src.cCredPres ?? undefined,
          pDifUf: src.pDifUf !== null ? Number(src.pDifUf) : undefined,
          pDifMun: src.pDifMun !== null ? Number(src.pDifMun) : undefined,
          pDifCbs: src.pDifCbs !== null ? Number(src.pDifCbs) : undefined,
          cstReg: src.cstReg ?? undefined,
          cClassTribReg: src.cClassTribReg ?? undefined,
          allowBcAdjustment: isTargetMei ? false : src.allowBcAdjustment,
          indDest: src.indDest ? (src.indDest as "0" | "1") : undefined,
          finNfse: src.finNfse ? (src.finNfse as "0" | "1") : undefined,
          indFinal: src.indFinal ? (src.indFinal as "0" | "1") : undefined,
          isDefault: shouldBeDefault,
        },
        tx,
      );

      await ensureIssuerCnae(
        targetIssuerId,
        created.cnaeCode,
        { isPrimary: shouldBeDefault },
        tx,
      );
    }
  });

  revalidatePath(`/issuers/${targetIssuerId}`);
  return {
    success: true,
    clonedCount: toClone.length,
    message: `${toClone.length} tributação(ões) copiada(s) com sucesso.`,
  };
}
