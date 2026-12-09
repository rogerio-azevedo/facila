"use server";

import { revalidatePath } from "next/cache";

import { issuerNfeSettingsSchema } from "@/schemas/issuer-nfe-settings";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { setNextFiscalNumberInternal } from "@/server/dal/fiscal-number-sequences";
import {
  getIssuerNfeSettings,
  updateIssuerIeCheckResult,
  upsertIssuerNfeSettingsRecord,
} from "@/server/dal/issuer-nfe-settings";
import { getIssuerById } from "@/server/dal/issuers";
import { db } from "@/server/db";
import { defaultProductInvoiceGateway } from "@/server/nfe/sefaz-gateway";
import { resolveSigningCertificateForEmission } from "@/server/nfse/certificate-provider";
import { can } from "@/server/policies";

export type IssuerNfeActionResult =
  | { ok: true; message: string; data?: Record<string, unknown> }
  | { ok: false; error: string };

export async function saveIssuerNfeSettingsAction(
  input: unknown,
): Promise<IssuerNfeActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:manage")) {
      throw new ForbiddenError();
    }

    const parsed = issuerNfeSettingsSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dados de configuração NF-e inválidos.",
      };
    }

    const issuer = await getIssuerById(parsed.data.issuerId);
    if (!issuer) {
      return { ok: false, error: "Emissor não encontrado." };
    }

    if (parsed.data.enabled && !issuer.stateRegistration?.replace(/\D/g, "")) {
      return {
        ok: false,
        error:
          "Informe a Inscrição Estadual (IE) no cadastro do emissor abaixo antes de habilitar a emissão de NF-e.",
      };
    }

    const { nextNumberOverride, ...settingsData } = parsed.data;

    await db.transaction(async (tx) => {
      await upsertIssuerNfeSettingsRecord(ctx.companyId, settingsData, tx);
      if (nextNumberOverride !== null) {
        await setNextFiscalNumberInternal(
          {
            companyId: ctx.companyId,
            issuerId: settingsData.issuerId,
            environment: settingsData.nfeEnvironment,
            model: "55",
            series: settingsData.defaultSeries,
            nextNumber: nextNumberOverride,
          },
          tx,
        );
      }
    });

    revalidatePath(`/issuers/${issuer.id}`);
    revalidatePath("/product-invoices");
    return {
      ok: true,
      message: "Configurações de NF-e (Modelo 55) salvas com sucesso.",
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para editar configurações fiscais." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao salvar configurações NF-e.",
    };
  }
}

export async function testIssuerSefazStatusAction(
  issuerId: string,
  environmentOverride?: "homologacao" | "producao",
): Promise<IssuerNfeActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:read")) {
      throw new ForbiddenError();
    }

    const [issuer, settings] = await Promise.all([
      getIssuerById(issuerId),
      getIssuerNfeSettings(issuerId),
    ]);
    if (!issuer) {
      return { ok: false, error: "Emissor não encontrado." };
    }

    const environment = environmentOverride ?? settings?.nfeEnvironment ?? "homologacao";
    const resolved = await resolveSigningCertificateForEmission(issuer);
    const cert = await resolved.certificateProvider.load();

    const status = await defaultProductInvoiceGateway.checkServiceStatus({
      ufOrIbge: issuer.municipalityUf || issuer.codMunicipioIbge,
      environment,
      cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    });

    if (!status.ok) {
      return {
        ok: false,
        error: `SEFAZ ${status.authority} (${environment}): [${status.cStat}] ${status.xMotivo}`,
      };
    }

    return {
      ok: true,
      message: `SEFAZ ${status.authority} (${environment}) online! [${status.cStat}] ${status.xMotivo}${status.tMed ? ` · Tempo médio ${status.tMed}s` : ""}`,
      data: {
        authority: status.authority,
        cStat: status.cStat,
        xMotivo: status.xMotivo,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Falha ao consultar status do serviço na SEFAZ.",
    };
  }
}

export async function consultIssuerSefazCadastroAction(
  issuerId: string,
): Promise<IssuerNfeActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:manage")) {
      throw new ForbiddenError();
    }

    const issuer = await getIssuerById(issuerId);
    if (!issuer) {
      return { ok: false, error: "Emissor não encontrado." };
    }

    const resolved = await resolveSigningCertificateForEmission(issuer);
    const cert = await resolved.certificateProvider.load();

    const result = await defaultProductInvoiceGateway.consultCadastro({
      ufOrIbge: issuer.municipalityUf || issuer.codMunicipioIbge,
      cnpj: issuer.cnpj,
      cert: { certPem: cert.certPem, keyPem: cert.keyPem },
    });

    const summary = result.ok
      ? `Habilitado · IE ${result.ie ?? "—"} (${result.xMotivo})`
      : `[${result.cStat}] ${result.xMotivo}${result.cSit ? ` · cSit=${result.cSit}` : ""}`;

    await updateIssuerIeCheckResult(issuer.id, ctx.companyId, {
      status: result.ok ? "active" : "warning",
      message: summary,
    });

    revalidatePath(`/issuers/${issuer.id}`);

    if (!result.ok) {
      return {
        ok: false,
        error: `Consulta Cadastro SEFAZ (${result.authority}): ${summary}`,
      };
    }

    return {
      ok: true,
      message: `Cadastro estadual verificado na SEFAZ ${result.authority}: ${summary}`,
      data: { ie: result.ie, xNome: result.xNome },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Falha ao consultar cadastro estadual (CadConsultaCadastro4) na SEFAZ.",
    };
  }
}
