import type {
  MobileAiQuotaDto,
  MobileCatalogProductDto,
  MobileCatalogServiceDto,
  MobileServiceOrderDto,
  MobileSyncMutation,
  MobileVanStockItemDto,
} from "@facila/shared";
import * as Network from "expo-network";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { useSession } from "@/features/auth/session-provider";
import {
  enqueueOutboxEntry,
  getLocalAiQuota,
  getLocalCatalog,
  getSyncMeta,
  listLocalOrders,
  listLocalVanStock,
  listPendingOutboxEntries,
  upsertSingleLocalOrder,
} from "./database";
import { runFullSync } from "./sync-engine";

type SyncContextValue = {
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  pendingCount: number;
  orders: MobileServiceOrderDto[];
  vanStock: MobileVanStockItemDto[];
  catalog: {
    products: MobileCatalogProductDto[];
    services: MobileCatalogServiceDto[];
  };
  aiQuota: MobileAiQuotaDto | null;
  syncNow: (forceFull?: boolean) => Promise<void>;
  enqueueAndOptimisticallyUpdate: (params: {
    mutation: MobileSyncMutation;
    optimisticOrder?: MobileServiceOrderDto;
    localFileUri?: string | null;
    localFileMime?: string | null;
    localFileName?: string | null;
  }) => Promise<void>;
  reloadFromSqlite: () => Promise<void>;
};

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const { status, company } = useSession();
  const companyId = company?.id ?? null;

  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [orders, setOrders] = useState<MobileServiceOrderDto[]>([]);
  const [vanStock, setVanStock] = useState<MobileVanStockItemDto[]>([]);
  const [catalog, setCatalog] = useState<{
    products: MobileCatalogProductDto[];
    services: MobileCatalogServiceDto[];
  }>({ products: [], services: [] });
  const [aiQuota, setAiQuota] = useState<MobileAiQuotaDto | null>(null);

  const syncingRef = useRef(false);

  const reloadFromSqlite = useCallback(async () => {
    if (!companyId) return;
    const [
      localOrders,
      localStock,
      localCatalog,
      localPending,
      savedSyncAt,
      savedQuota,
    ] = await Promise.all([
      listLocalOrders(companyId),
      listLocalVanStock(companyId),
      getLocalCatalog(companyId),
      listPendingOutboxEntries(companyId),
      getSyncMeta(`last_sync_at:${companyId}`),
      getLocalAiQuota(companyId),
    ]);

    setOrders(localOrders);
    setVanStock(localStock);
    setCatalog(localCatalog);
    setPendingCount(localPending.length);
    setLastSyncAt(savedSyncAt);
    setAiQuota(savedQuota);
  }, [companyId]);

  const syncNow = useCallback(
    async (forceFull = false) => {
      if (!companyId || status !== "signedIn" || syncingRef.current) return;
      syncingRef.current = true;
      setIsSyncing(true);
      setLastSyncError(null);
      try {
        await runFullSync(companyId, { forceFullPull: forceFull });
        await reloadFromSqlite();
      } catch (err) {
        setLastSyncError(
          err instanceof Error ? err.message : "Não foi possível sincronizar agora.",
        );
        await reloadFromSqlite();
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [companyId, reloadFromSqlite, status],
  );

  useEffect(() => {
    const sub = Network.addNetworkStateListener((state) => {
      const online =
        state.isConnected !== false && state.isInternetReachable !== false;
      setIsOnline(online);
      if (online && companyId && status === "signedIn") {
        void syncNow(false);
      }
    });
    void Network.getNetworkStateAsync()
      .then((state) => {
        setIsOnline(
          state.isConnected !== false && state.isInternetReachable !== false,
        );
      })
      .catch(() => undefined);

    return () => sub.remove();
  }, [companyId, status, syncNow]);

  useEffect(() => {
    if (status !== "signedIn" || !companyId) return;
    const timer = setTimeout(() => {
      void reloadFromSqlite().then(() => syncNow(false));
    }, 0);
    return () => clearTimeout(timer);
  }, [companyId, reloadFromSqlite, status, syncNow]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && status === "signedIn" && companyId && isOnline) {
        void syncNow(false);
      }
    });
    return () => sub.remove();
  }, [companyId, isOnline, status, syncNow]);

  const enqueueAndOptimisticallyUpdate = useCallback(
    async (params: {
      mutation: MobileSyncMutation;
      optimisticOrder?: MobileServiceOrderDto;
      localFileUri?: string | null;
      localFileMime?: string | null;
      localFileName?: string | null;
    }) => {
      if (!companyId) return;
      await enqueueOutboxEntry({
        companyId,
        mutation: params.mutation,
        localFileUri: params.localFileUri,
        localFileMime: params.localFileMime,
        localFileName: params.localFileName,
      });

      if (params.optimisticOrder) {
        await upsertSingleLocalOrder(companyId, params.optimisticOrder);
      }
      await reloadFromSqlite();

      if (isOnline) {
        void syncNow(false);
      }
    },
    [companyId, isOnline, reloadFromSqlite, syncNow],
  );

  return (
    <SyncContext.Provider
      value={{
        isOnline,
        isSyncing,
        lastSyncAt,
        lastSyncError,
        pendingCount,
        orders,
        vanStock,
        catalog,
        aiQuota,
        syncNow,
        enqueueAndOptimisticallyUpdate,
        reloadFromSqlite,
      }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSync(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error("useSync precisa estar dentro de SyncProvider.");
  }
  return ctx;
}
