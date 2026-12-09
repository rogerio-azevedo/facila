import "server-only";

import { DEFAULT_CRM_LOSS_REASONS, DEFAULT_CRM_PIPELINE_STAGES } from "@/lib/crm-helpers";
import {
  createDefaultCompanyCrmSettingsInternal,
  getCompanyCrmSettingsInternal,
  type CompanyCrmSettingsRecord,
} from "@/server/dal/company-crm-settings";
import {
  createCrmLossReasonsBatchInternal,
  listCrmLossReasonsInternal,
  type CrmLossReasonRecord,
} from "@/server/dal/crm-loss-reasons";
import {
  createCrmPipelineStagesBatchInternal,
  listCrmPipelineStagesInternal,
  type CrmPipelineStageRecord,
} from "@/server/dal/crm-pipeline-stages";
import {
  createCrmPipelineInternal,
  listCrmPipelinesInternal,
  type CrmPipelineRecord,
} from "@/server/dal/crm-pipelines";
import { db } from "@/server/db";

export class CrmDisabledError extends Error {
  constructor() {
    super("O módulo de CRM está desativado para esta empresa.");
    this.name = "CrmDisabledError";
  }
}

export type CrmBootstrapBundle = {
  settings: CompanyCrmSettingsRecord;
  pipelines: CrmPipelineRecord[];
  stages: CrmPipelineStageRecord[];
  lossReasons: CrmLossReasonRecord[];
};

/**
 * Garante de forma idempotente que a empresa possua configurações de CRM,
 * um funil padrão pronto para uso em 0 cliques (com etapas, probabilidades e rottingDays)
 * e motivos de perda estruturados.
 */
export async function ensureCrmInitializedForCompany(
  companyId: string,
): Promise<CrmBootstrapBundle> {
  const [existingSettings, existingPipelines, existingLossReasons] = await Promise.all([
    getCompanyCrmSettingsInternal(companyId),
    listCrmPipelinesInternal(companyId),
    listCrmLossReasonsInternal(companyId),
  ]);

  if (existingSettings && existingPipelines.length > 0 && existingLossReasons.length > 0) {
    const stages = await listCrmPipelineStagesInternal(companyId);
    if (stages.length > 0) {
      return {
        settings: existingSettings,
        pipelines: existingPipelines,
        stages,
        lossReasons: existingLossReasons,
      };
    }
  }

  return db.transaction(async (tx) => {
    const settings =
      (await getCompanyCrmSettingsInternal(companyId, tx)) ??
      (await createDefaultCompanyCrmSettingsInternal(companyId, tx));

    let pipelines = await listCrmPipelinesInternal(companyId, tx);
    if (pipelines.length === 0) {
      const createdPipeline = await createCrmPipelineInternal(
        companyId,
        {
          name: "Funil Comercial",
          description: "Esteira padrão de qualificação, proposta e fechamento.",
          isDefault: true,
          position: 0,
        },
        tx,
      );
      pipelines = [createdPipeline];
    }

    let stages = await listCrmPipelineStagesInternal(companyId, undefined, tx);
    if (stages.length === 0) {
      const defaultPipeline = pipelines.find((p) => p.isDefault) ?? pipelines[0]!;
      stages = await createCrmPipelineStagesBatchInternal(
        companyId,
        DEFAULT_CRM_PIPELINE_STAGES.map((stage) => ({
          pipelineId: defaultPipeline.id,
          name: stage.name,
          kind: stage.kind,
          position: stage.position,
          probabilityPercent: stage.probabilityPercent,
          rottingDays: stage.rottingDays,
          colorToken: stage.colorToken as "sky" | "primary" | "warning" | "success" | "destructive",
        })),
        tx,
      );
    }

    let lossReasons = await listCrmLossReasonsInternal(companyId, false, tx);
    if (lossReasons.length === 0) {
      lossReasons = await createCrmLossReasonsBatchInternal(
        companyId,
        DEFAULT_CRM_LOSS_REASONS,
        tx,
      );
    }

    return { settings, pipelines, stages, lossReasons };
  });
}

export async function assertCrmEnabledForCompany(
  companyId: string,
): Promise<CrmBootstrapBundle> {
  const bundle = await ensureCrmInitializedForCompany(companyId);
  if (!bundle.settings.enabled) {
    throw new CrmDisabledError();
  }
  return bundle;
}
