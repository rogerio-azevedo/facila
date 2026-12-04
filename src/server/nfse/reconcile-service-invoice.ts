import "server-only";

import https from "node:https";
import { eq } from "drizzle-orm";
import {
  AMBIENTE_ENDPOINTS,
  Ambiente,
  HttpStatusError,
  NetworkError,
  NotFoundError,
  ReceitaRejectionError,
  ServerError,
  TimeoutError,
  TipoAmbiente,
  TooManyRequestsError,
  defaultIsTransient,
  isPendingEmission,
  isPendingEventoCancelamento,
  type DpsStatusResult,
  type NfseClient,
  type PendingEvent,
  type RetryStore,
} from "open-nfse";

import { formatReceitaRejectionError } from "@/lib/format-receita-rejection";
import {
  buildPersistFailedPayload,
  isE2400DpsIdLengthError,
  stripDpsPrefixForE2400,
} from "@/lib/nfse-reconcile-helpers";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { getIssuerByIdInternal, markIssuerProxyVerifiedInternal } from "@/server/dal/issuers";
import {
  buildPersistFailedReason,
  getServiceInvoiceById,
  getServiceInvoiceByIdInternal,
  listPendingReconciliationInvoicesInternal,
  parsePersistFailedReason,
  updateServiceInvoice,
  type ServiceInvoiceRecord,
} from "@/server/dal/service-invoices";
import { db } from "@/server/db";
import { accountsReceivable } from "@/server/db/schema";
import { cancelLinkedInterBoletoForAccount } from "@/server/inter/boleto";
import {
  IssuerCertificateProvider,
  resolveSigningIssuerForEmission,
} from "@/server/nfse/certificate-provider";
import { buildNfseClient, type BuildNfseClientIssuer } from "@/server/nfse/client";
import {
  persistAuthorizedInvoice,
  recoverPersistFailedEmissionInternal,
} from "@/server/nfse/emit-service-invoice";
import {
  PostgresRetryStore,
  deleteRetryEntriesByServiceInvoiceIdInternal,
  findRetryEntryByServiceInvoiceIdInternal,
  listPendingRetryScopesInternal,
  listRetryRowsByScopeInternal,
} from "@/server/nfse/retry-store";
import { can } from "@/server/policies";

export type ReconcileServiceInvoiceResult = {
  serviceInvoiceId: string;
  outcome: "authorized" | "rejected" | "pending_retry" | "canceled" | "error";
  dpsNumber: number;
  accessKey?: string;
  message: string;
};

export type ReconcileBatchSummary = {
  checkedInvoices: number;
  authorized: number;
  rejected: number;
  canceled: number;
  stillPending: number;
  errors: number;
};

async function fetchDpsStatusWithoutPrefix(
  issuer: BuildNfseClientIssuer,
  signingIssuer: BuildNfseClientIssuer,
  strippedIdDps: string,
  options?: { internal?: boolean },
): Promise<DpsStatusResult> {
  const ambiente =
    issuer.environment === "producao" ? Ambiente.Producao : Ambiente.ProducaoRestrita;
  const baseUrl = AMBIENTE_ENDPOINTS[ambiente].sefin.replace(/\/$/, "");
  const targetUrl = new URL(`${baseUrl}/dps/${encodeURIComponent(strippedIdDps)}`);

  const cert = await new IssuerCertificateProvider(
    signingIssuer.id,
    options?.internal ? { companyId: signingIssuer.companyId } : undefined,
  ).load();

  const response = await new Promise<{ statusCode: number; body: string }>((resolve, reject) => {
    const req = https.request(
      targetUrl,
      {
        method: "GET",
        key: cert.keyPem,
        cert: cert.certPem,
        headers: {
          Accept: "application/json",
        },
        timeout: 30_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer | string) => {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        });
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new TimeoutError(30_000));
    });
    req.on("error", (err) => {
      if (err instanceof TimeoutError) {
        reject(err);
      } else {
        reject(new NetworkError(err.message, { cause: err }));
      }
    });
    req.end();
  });

  if (response.statusCode === 404) {
    throw new NotFoundError(response.body);
  }
  if (response.statusCode === 429) {
    throw new TooManyRequestsError(response.body);
  }
  if (response.statusCode >= 500) {
    throw new ServerError(response.statusCode, response.body);
  }
  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new HttpStatusError(response.statusCode, response.body);
  }

  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(response.body) as Record<string, unknown>;
  } catch (cause) {
    throw new NetworkError("GET /dps (42 dígitos) devolveu JSON inválido", { cause });
  }

  if (typeof raw?.chaveAcesso !== "string" || raw.chaveAcesso.length === 0) {
    throw new NetworkError("GET /dps (42 dígitos) devolveu 200 sem chaveAcesso no corpo");
  }

  return {
    chaveAcesso: raw.chaveAcesso,
    idDps: typeof raw.idDps === "string" ? raw.idDps : `DPS${strippedIdDps}`,
    tipoAmbiente:
      raw.tipoAmbiente === 1 ? TipoAmbiente.Producao : TipoAmbiente.Homologacao,
    versaoAplicativo: typeof raw.versaoAplicativo === "string" ? raw.versaoAplicativo : "",
    dataHoraProcessamento: new Date(
      typeof raw.dataHoraProcessamento === "string" ? raw.dataHoraProcessamento : Date.now(),
    ),
  };
}

/**
 * Consulta `GET /dps/{idDps}` com fallback automático de 42 dígitos (sem prefixo "DPS")
 * para contornar o erro 400 E2400 da Sefin Produção Restrita 1.6.0.
 */
async function queryDpsStatusWithE2400Fallback(
  client: NfseClient,
  issuer: BuildNfseClientIssuer,
  signingIssuer: BuildNfseClientIssuer,
  idDps: string,
  options?: { internal?: boolean },
): Promise<DpsStatusResult> {
  try {
    return await client.fetchDpsStatus(idDps);
  } catch (error) {
    if (!isE2400DpsIdLengthError(error)) {
      throw error;
    }

    const stripped = stripDpsPrefixForE2400(idDps);
    if (!stripped) {
      throw error;
    }

    return fetchDpsStatusWithoutPrefix(issuer, signingIssuer, stripped, options);
  }
}

function createImmediateRetryStoreWrapper(baseStore: RetryStore): RetryStore {
  return {
    save: (entry: PendingEvent) => baseStore.save(entry),
    delete: (id: string) => baseStore.delete(id),
    list: async () => {
      const entries = await baseStore.list();
      return entries.map((entry) => {
        const copy = { ...entry };
        delete (copy as { notBefore?: Date }).notBefore;
        return copy;
      });
    },
  };
}

async function markInvoiceRejectedAfterReconciliation(
  invoice: ServiceInvoiceRecord,
  reason: string,
) {
  await db.transaction(async (tx) => {
    await updateServiceInvoice(
      invoice.id,
      {
        status: "rejected",
        rejectionReason: reason,
      },
      tx,
    );

    await tx
      .update(accountsReceivable)
      .set({
        nfseStatus: "rejected",
        activeServiceInvoiceId: null,
        updatedAt: new Date(),
      })
      .where(eq(accountsReceivable.id, invoice.accountReceivableId));
  });
}

async function savePersistFailedFromAuthorized(params: {
  invoice: ServiceInvoiceRecord;
  chaveAcesso: string;
  xmlNfse?: string;
  dpsXml?: string;
  idDps?: string;
}) {
  const persistPayload = buildPersistFailedPayload({
    chaveAcesso: params.chaveAcesso,
    xmlNfse: params.xmlNfse,
    dpsXml: params.dpsXml,
    idDps: params.idDps ?? params.invoice.dpsId ?? undefined,
    nDPS: params.invoice.dpsNumber,
    issuerId: params.invoice.issuerId,
    issuerServiceProfileId: params.invoice.issuerServiceProfileId,
    dpsSeries: params.invoice.dpsSeries,
    environment: params.invoice.environment,
  });

  await db
    .update(accountsReceivable)
    .set({
      nfseStatus: "error",
      updatedAt: new Date(),
    })
    .where(eq(accountsReceivable.id, params.invoice.accountReceivableId));

  await updateServiceInvoice(params.invoice.id, {
    status: "error",
    accessKey: params.chaveAcesso,
    rejectionReason: buildPersistFailedReason(persistPayload),
  });
}

export async function reconcileServiceInvoiceInternal(
  invoice: ServiceInvoiceRecord,
  options?: { internal?: boolean; ignoreNotBefore?: boolean },
): Promise<ReconcileServiceInvoiceResult> {
  if (invoice.status === "authorized") {
    return {
      serviceInvoiceId: invoice.id,
      outcome: "authorized",
      dpsNumber: invoice.dpsNumber,
      accessKey: invoice.accessKey ?? undefined,
      message: "Esta NFS-e já está autorizada.",
    };
  }

  if (invoice.status === "canceled") {
    return {
      serviceInvoiceId: invoice.id,
      outcome: "canceled",
      dpsNumber: invoice.dpsNumber,
      accessKey: invoice.accessKey ?? undefined,
      message: "Esta NFS-e já está cancelada.",
    };
  }

  if (parsePersistFailedReason(invoice.rejectionReason)) {
    const recoveredId = await recoverPersistFailedEmissionInternal(invoice, {
      internal: options?.internal,
    });
    if (recoveredId) {
      const updated = await getServiceInvoiceByIdInternal(recoveredId);
      return {
        serviceInvoiceId: recoveredId,
        outcome: "authorized",
        dpsNumber: updated?.dpsNumber ?? invoice.dpsNumber,
        accessKey: updated?.accessKey ?? undefined,
        message: "NFS-e recuperada e salva com sucesso.",
      };
    }
  }

  const issuer = await getIssuerByIdInternal(invoice.companyId, invoice.issuerId);
  if (!issuer) {
    throw new Error("issuer-not-found");
  }

  const retryRow = await findRetryEntryByServiceInvoiceIdInternal(invoice.id);
  const pendingEmissionEntry =
    retryRow && isPendingEmission(retryRow.entry) ? retryRow.entry : null;
  const idDps = invoice.dpsId ?? pendingEmissionEntry?.idDps ?? null;

  if (!idDps) {
    const ageMs = Date.now() - invoice.updatedAt.getTime();
    if (!options?.ignoreNotBefore && ageMs < 5 * 60 * 1000) {
      return {
        serviceInvoiceId: invoice.id,
        outcome: "pending_retry",
        dpsNumber: invoice.dpsNumber,
        message: "Emissão ainda em processamento inicial. Aguarde alguns instantes.",
      };
    }

    const reason =
      "Tentativa interrompida antes do envio à Sefin Nacional. É seguro emitir uma nova NFS-e.";
    await markInvoiceRejectedAfterReconciliation(invoice, reason);
    return {
      serviceInvoiceId: invoice.id,
      outcome: "rejected",
      dpsNumber: invoice.dpsNumber,
      message: reason,
    };
  }

  const issuerForEnv: BuildNfseClientIssuer = {
    ...issuer,
    environment: invoice.environment,
  };

  const { signingIssuer, isDelegated } = await resolveSigningIssuerForEmission(issuer, {
    internal: true,
    requireActiveProxy: false,
  });

  const singleInvoiceStore = new PostgresRetryStore({
    companyId: invoice.companyId,
    issuerId: invoice.issuerId,
    environment: invoice.environment,
    serviceInvoiceId: invoice.id,
    filterServiceInvoiceId: invoice.id,
  });

  const client = buildNfseClient(issuerForEnv, {
    signingIssuer,
    serviceInvoiceId: invoice.id,
    internal: options?.internal,
    retryStore: singleInvoiceStore,
  });

  try {
    // 1. Consulta direta `GET /dps/{idDps}`: se a Sefin já gerou a NFS-e, baixa e persiste sem re-POST
    let dpsStatus: DpsStatusResult | null = null;
    try {
      dpsStatus = await queryDpsStatusWithE2400Fallback(
        client,
        issuerForEnv,
        signingIssuer,
        idDps,
        {
          internal: options?.internal,
        },
      );
    } catch (lookupError) {
      if (!(lookupError instanceof NotFoundError)) {
        const message = defaultIsTransient(lookupError)
          ? "A Sefin Nacional continua instável para consulta. Tente conferir novamente em alguns instantes."
          : lookupError instanceof Error
            ? `Não foi possível conferir o status na Sefin Nacional: ${lookupError.message}`
            : "Não foi possível conferir o status na Sefin Nacional.";

        await updateServiceInvoice(invoice.id, {
          status: "pending_retry",
          rejectionReason: message,
        });

        return {
          serviceInvoiceId: invoice.id,
          outcome: "pending_retry",
          dpsNumber: invoice.dpsNumber,
          message,
        };
      }
    }

    if (dpsStatus) {
      const fetched = await client.fetchByChave(dpsStatus.chaveAcesso);
      try {
        await persistAuthorizedInvoice({
          companyId: invoice.companyId,
          serviceInvoiceId: invoice.id,
          accountReceivableId: invoice.accountReceivableId,
          issuerId: invoice.issuerId,
          issuerServiceProfileId: invoice.issuerServiceProfileId,
          issuerMunicipalRegistration: issuer.municipalRegistration,
          environment: invoice.environment,
          accessKey: fetched.chaveAcesso,
          dpsId: idDps,
          dpsXml: pendingEmissionEntry?.xmlAssinado,
          nfseXml: fetched.xmlNfse,
          nfse: fetched.nfse,
        });
      } catch {
        await savePersistFailedFromAuthorized({
          invoice,
          chaveAcesso: fetched.chaveAcesso,
          xmlNfse: fetched.xmlNfse,
          dpsXml: pendingEmissionEntry?.xmlAssinado,
          idDps,
        });

        return {
          serviceInvoiceId: invoice.id,
          outcome: "error",
          dpsNumber: invoice.dpsNumber,
          accessKey: fetched.chaveAcesso,
          message:
            "A NFS-e foi encontrada autorizada na Sefin, mas houve falha ao salvar os arquivos localmente. Use Recuperar emissão.",
        };
      }

      await deleteRetryEntriesByServiceInvoiceIdInternal(invoice.companyId, invoice.id).catch(
        () => undefined,
      );

      if (isDelegated) {
        await markIssuerProxyVerifiedInternal(invoice.companyId, invoice.issuerId).catch(
          () => undefined,
        );
      }

      return {
        serviceInvoiceId: invoice.id,
        outcome: "authorized",
        dpsNumber: invoice.dpsNumber,
        accessKey: fetched.chaveAcesso,
        message: "NFS-e localizada na Sefin Nacional e sincronizada com sucesso.",
      };
    }

    // 2. Sefin confirmou 404 (não existe nota para este idDps).
    // Se temos o XML assinado no RetryStore, re-enviamos exatamente o mesmo infDPS.Id via replayPendingEvents.
    if (pendingEmissionEntry) {
      const replayStore = options?.ignoreNotBefore
        ? createImmediateRetryStoreWrapper(singleInvoiceStore)
        : singleInvoiceStore;

      const replayItems = await client.replayPendingEvents(replayStore);
      const item = replayItems.find((entry) => entry.id === pendingEmissionEntry.id);

      if (!item) {
        return {
          serviceInvoiceId: invoice.id,
          outcome: "pending_retry",
          dpsNumber: invoice.dpsNumber,
          message: "Aguardando janela de nova tentativa (backoff) na Sefin Nacional.",
        };
      }

      if (item.status === "success_emission") {
        try {
          await persistAuthorizedInvoice({
            companyId: invoice.companyId,
            serviceInvoiceId: invoice.id,
            accountReceivableId: invoice.accountReceivableId,
            issuerId: invoice.issuerId,
            issuerServiceProfileId: invoice.issuerServiceProfileId,
            issuerMunicipalRegistration: issuer.municipalRegistration,
            environment: invoice.environment,
            accessKey: item.emission.chaveAcesso,
            dpsId: idDps,
            dpsXml: pendingEmissionEntry.xmlAssinado,
            nfseXml: item.emission.xmlNfse,
            nfse: item.emission.nfse,
          });
        } catch {
          await savePersistFailedFromAuthorized({
            invoice,
            chaveAcesso: item.emission.chaveAcesso,
            xmlNfse: item.emission.xmlNfse,
            dpsXml: pendingEmissionEntry.xmlAssinado,
            idDps,
          });

          return {
            serviceInvoiceId: invoice.id,
            outcome: "error",
            dpsNumber: invoice.dpsNumber,
            accessKey: item.emission.chaveAcesso,
            message:
              "A NFS-e foi autorizada na Sefin, mas houve falha ao salvar localmente. Use Recuperar emissão.",
          };
        }

        return {
          serviceInvoiceId: invoice.id,
          outcome: "authorized",
          dpsNumber: invoice.dpsNumber,
          accessKey: item.emission.chaveAcesso,
          message: "NFS-e autorizada pela Sefin Nacional na conferência.",
        };
      }

      if (item.status === "success_emission_unreadable") {
        await savePersistFailedFromAuthorized({
          invoice,
          chaveAcesso: item.error.chaveAcesso,
          xmlNfse: item.error.xmlNfse,
          dpsXml: pendingEmissionEntry.xmlAssinado,
          idDps: item.error.idDps ?? idDps,
        });

        return {
          serviceInvoiceId: invoice.id,
          outcome: "error",
          dpsNumber: invoice.dpsNumber,
          accessKey: item.error.chaveAcesso,
          message:
            "A NFS-e foi autorizada pela Sefin, mas a resposta precisa ser recuperada. Use Recuperar emissão.",
        };
      }

      if (item.status === "still_pending") {
        const message =
          "A Sefin Nacional continua instável. A emissão permanece na fila de confirmação automática.";
        await updateServiceInvoice(invoice.id, {
          status: "pending_retry",
          rejectionReason: message,
        });
        return {
          serviceInvoiceId: invoice.id,
          outcome: "pending_retry",
          dpsNumber: invoice.dpsNumber,
          message,
        };
      }

      if (item.status === "failed_permanent") {
        const rejectionMessage =
          item.error instanceof ReceitaRejectionError
            ? formatReceitaRejectionError(item.error)
            : item.error.message || "Rejeitada pela Sefin Nacional.";
        await markInvoiceRejectedAfterReconciliation(invoice, rejectionMessage);
        return {
          serviceInvoiceId: invoice.id,
          outcome: "rejected",
          dpsNumber: invoice.dpsNumber,
          message: rejectionMessage,
        };
      }

      return {
        serviceInvoiceId: invoice.id,
        outcome: "pending_retry",
        dpsNumber: invoice.dpsNumber,
        message: "Aguardando confirmação da Sefin Nacional.",
      };
    }

    // 3. 404 na Sefin e sem XML pendente no RetryStore -> seguro liberar para nova emissão
    const notFoundMessage =
      "Nota não localizada na Sefin Nacional após falha de comunicação. É seguro emitir uma nova NFS-e.";
    await markInvoiceRejectedAfterReconciliation(invoice, notFoundMessage);
    return {
      serviceInvoiceId: invoice.id,
      outcome: "rejected",
      dpsNumber: invoice.dpsNumber,
      message: notFoundMessage,
    };
  } finally {
    await client.close().catch(() => undefined);
  }
}

export async function reconcileServiceInvoice(
  serviceInvoiceId: string,
): Promise<ReconcileServiceInvoiceResult> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "accounts-receivable:manage")) {
    throw new ForbiddenError();
  }

  const invoice = await getServiceInvoiceById(serviceInvoiceId);
  if (!invoice) {
    throw new Error("service-invoice-not-found");
  }

  return reconcileServiceInvoiceInternal(invoice, {
    internal: false,
    ignoreNotBefore: true,
  });
}

export async function reconcileAllPendingNfseInternal(): Promise<ReconcileBatchSummary> {
  const summary: ReconcileBatchSummary = {
    checkedInvoices: 0,
    authorized: 0,
    rejected: 0,
    canceled: 0,
    stillPending: 0,
    errors: 0,
  };

  // 1. Reconcilia todas as notas em pending_retry ou presas em pending há mais de 5 minutos
  const pendingInvoices = await listPendingReconciliationInvoicesInternal({
    stalePendingBefore: new Date(Date.now() - 5 * 60 * 1000),
    limit: 50,
  });

  for (const invoice of pendingInvoices) {
    summary.checkedInvoices += 1;
    try {
      const result = await reconcileServiceInvoiceInternal(invoice, {
        internal: true,
        ignoreNotBefore: false,
      });
      if (result.outcome === "authorized") summary.authorized += 1;
      else if (result.outcome === "rejected") summary.rejected += 1;
      else if (result.outcome === "canceled") summary.canceled += 1;
      else if (result.outcome === "pending_retry") summary.stillPending += 1;
      else summary.errors += 1;
    } catch (error) {
      summary.errors += 1;
      console.error("[nfse-reconcile] Falha ao reconciliar nota:", {
        serviceInvoiceId: invoice.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  // 2. Drena eventos pendentes de cancelamento (101101) agrupados por (companyId, issuerId, environment)
  const scopes = await listPendingRetryScopesInternal();
  for (const scope of scopes) {
    const rows = await listRetryRowsByScopeInternal(scope);
    const cancelRows = rows.filter((row) => isPendingEventoCancelamento(row.entry));
    if (cancelRows.length === 0) {
      continue;
    }

    const issuer = await getIssuerByIdInternal(scope.companyId, scope.issuerId);
    if (!issuer) {
      continue;
    }

    let signingIssuer;
    try {
      const resolved = await resolveSigningIssuerForEmission(issuer, {
        internal: true,
        requireActiveProxy: false,
      });
      signingIssuer = resolved.signingIssuer;
    } catch (error) {
      summary.errors += 1;
      console.error("[nfse-reconcile] Falha ao resolver certificado do procurador:", {
        scope,
        error: error instanceof Error ? error.message : String(error),
      });
      continue;
    }

    const rowById = new Map(cancelRows.map((row) => [row.id, row]));
    const baseStore = new PostgresRetryStore(scope);
    const cancelOnlyStore: RetryStore = {
      save: (entry) => baseStore.save(entry),
      delete: (id) => baseStore.delete(id),
      list: async () => cancelRows.map((row) => row.entry),
    };

    const client = buildNfseClient(
      { ...issuer, environment: scope.environment },
      { signingIssuer, internal: true, retryStore: cancelOnlyStore },
    );

    try {
      const items = await client.replayPendingEvents(cancelOnlyStore);
      for (const item of items) {
        const matchedRow = rowById.get(item.id);
        if (item.status === "success" && matchedRow?.serviceInvoiceId) {
          const invoice = await getServiceInvoiceByIdInternal(matchedRow.serviceInvoiceId);
          if (invoice && invoice.status !== "canceled") {
            const cancelReason =
              isPendingEventoCancelamento(matchedRow.entry) && matchedRow.entry.xMotivo
                ? matchedRow.entry.xMotivo
                : invoice.cancelReason ?? "Cancelamento confirmado via reconciliação Sefin";

            await db.transaction(async (tx) => {
              await updateServiceInvoice(
                invoice.id,
                {
                  status: "canceled",
                  canceledAt: new Date(),
                  cancelReason,
                },
                tx,
              );
              await tx
                .update(accountsReceivable)
                .set({
                  nfseStatus: "canceled",
                  updatedAt: new Date(),
                })
                .where(eq(accountsReceivable.id, invoice.accountReceivableId));
            });

            await cancelLinkedInterBoletoForAccount(
              invoice.companyId,
              invoice.accountReceivableId,
            ).catch(() => undefined);
            summary.canceled += 1;
          }
        } else if (item.status === "still_pending") {
          summary.stillPending += 1;
        } else if (item.status === "failed_permanent") {
          console.warn("[nfse-reconcile] Cancelamento pendente rejeitado permanentemente:", {
            entryId: item.id,
            serviceInvoiceId: matchedRow?.serviceInvoiceId,
            error: item.error.message,
          });
          summary.errors += 1;
        }
      }
    } catch (error) {
      summary.errors += 1;
      console.error("[nfse-reconcile] Falha ao drenar cancelamentos do escopo:", {
        scope,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  return summary;
}
