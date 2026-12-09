import type {
  MobileSyncMutation,
  MobileSyncPullResponse,
  MobileSyncPushResponse,
} from "@facila/shared";

import { apiRequest } from "@/lib/api/client";
import {
  getSyncMeta,
  listPendingOutboxEntries,
  markOutboxEntryFailed,
  removeOutboxEntry,
  saveLocalAiQuota,
  saveLocalCatalog,
  saveLocalOrders,
  saveLocalVanStock,
  setSyncMeta,
} from "./database";
import { uploadLocalFileToR2Presigned } from "./upload-media";

export function generateClientMutationId(): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const randomPart2 = Math.random().toString(36).slice(2, 10);
  return `mob-${Date.now()}-${randomPart}-${randomPart2}`;
}

export async function runFullSync(
  companyId: string,
  options: { forceFullPull?: boolean } = {},
): Promise<{ pushed: number; pulledOrders: number; pendingRemaining: number }> {
  const pending = await listPendingOutboxEntries(companyId);
  const readyToPush: MobileSyncMutation[] = [];

  for (const entry of pending) {
    let mutation = entry.mutation;
    if (mutation.type === "register_attachment" && entry.localFileUri && !mutation.fileKey) {
      try {
        const uploaded = await uploadLocalFileToR2Presigned({
          serviceOrderId: mutation.serviceOrderId,
          localUri: entry.localFileUri,
          fileName: entry.localFileName || mutation.fileName,
          mimeType: entry.localFileMime || mutation.mimeType,
          fileSize: mutation.fileSize,
        });
        mutation = {
          ...mutation,
          fileKey: uploaded.fileKey,
        };
      } catch (err) {
        await markOutboxEntryFailed(
          entry.clientMutationId,
          err instanceof Error ? err.message : "Falha no upload R2.",
        );
        continue;
      }
    }
    readyToPush.push(mutation);
  }

  let pushed = 0;
  if (readyToPush.length > 0) {
    const pushRes = await apiRequest<MobileSyncPushResponse>("/api/mobile/v1/sync/push", {
      method: "POST",
      body: { mutations: readyToPush },
    });

    for (const res of pushRes.results) {
      if (res.status === "applied" || res.status === "duplicate") {
        await removeOutboxEntry(res.clientMutationId);
        pushed += 1;
      } else {
        await markOutboxEntryFailed(
          res.clientMutationId,
          res.error || "Erro ao sincronizar.",
        );
      }
    }
  }

  const cursorKey = `sync_cursor:${companyId}`;
  const since = options.forceFullPull ? null : await getSyncMeta(cursorKey);
  const query = since ? `?since=${encodeURIComponent(since)}` : "";

  const pullRes = await apiRequest<MobileSyncPullResponse>(
    `/api/mobile/v1/sync/pull${query}`,
    { method: "GET" },
  );

  await Promise.all([
    saveLocalOrders(companyId, pullRes.orders, pullRes.fullSync),
    saveLocalVanStock(companyId, pullRes.vanStock),
    saveLocalCatalog(companyId, pullRes.catalog),
    saveLocalAiQuota(companyId, pullRes.aiQuota),
    setSyncMeta(cursorKey, pullRes.serverTime),
    setSyncMeta(`last_sync_at:${companyId}`, pullRes.serverTime),
  ]);

  const remaining = await listPendingOutboxEntries(companyId);
  return {
    pushed,
    pulledOrders: pullRes.orders.length,
    pendingRemaining: remaining.length,
  };
}
