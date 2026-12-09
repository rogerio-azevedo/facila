import type {
  MobileAiQuotaDto,
  MobileCatalogProductDto,
  MobileCatalogServiceDto,
  MobileServiceOrderDto,
  MobileSyncMutation,
  MobileVanStockItemDto,
} from "@facila/shared";
import * as SQLite from "expo-sqlite";

const DB_NAME = "facila-campo-v1.db";

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getOfflineDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS local_orders (
          id TEXT PRIMARY KEY NOT NULL,
          company_id TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          payload_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS local_van_stock (
          key TEXT PRIMARY KEY NOT NULL,
          company_id TEXT NOT NULL,
          payload_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS local_catalog (
          company_id TEXT PRIMARY KEY NOT NULL,
          products_json TEXT NOT NULL,
          services_json TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sync_outbox (
          client_mutation_id TEXT PRIMARY KEY NOT NULL,
          company_id TEXT NOT NULL,
          mutation_type TEXT NOT NULL,
          payload_json TEXT NOT NULL,
          local_file_uri TEXT,
          local_file_mime TEXT,
          local_file_name TEXT,
          status TEXT NOT NULL DEFAULT 'pending',
          error_message TEXT,
          created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sync_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function saveLocalOrders(
  companyId: string,
  orders: MobileServiceOrderDto[],
  fullReplace = false,
): Promise<void> {
  const db = await getOfflineDb();
  await db.withTransactionAsync(async () => {
    if (fullReplace) {
      await db.runAsync("DELETE FROM local_orders WHERE company_id = ?", [companyId]);
    }
    for (const order of orders) {
      await db.runAsync(
        `INSERT OR REPLACE INTO local_orders (id, company_id, status, updated_at, payload_json)
         VALUES (?, ?, ?, ?, ?)`,
        [order.id, companyId, order.status, order.updatedAt, JSON.stringify(order)],
      );
    }
  });
}

export async function upsertSingleLocalOrder(
  companyId: string,
  order: MobileServiceOrderDto,
): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_orders (id, company_id, status, updated_at, payload_json)
     VALUES (?, ?, ?, ?, ?)`,
    [order.id, companyId, order.status, order.updatedAt, JSON.stringify(order)],
  );
}

export async function listLocalOrders(companyId: string): Promise<MobileServiceOrderDto[]> {
  const db = await getOfflineDb();
  const rows = await db.getAllAsync<{ payload_json: string }>(
    `SELECT payload_json FROM local_orders WHERE company_id = ? ORDER BY updated_at DESC`,
    [companyId],
  );
  return rows.map((r) => JSON.parse(r.payload_json) as MobileServiceOrderDto);
}

export async function getLocalOrderById(
  companyId: string,
  orderId: string,
): Promise<MobileServiceOrderDto | null> {
  const db = await getOfflineDb();
  const row = await db.getFirstAsync<{ payload_json: string }>(
    `SELECT payload_json FROM local_orders WHERE company_id = ? AND id = ?`,
    [companyId, orderId],
  );
  return row ? (JSON.parse(row.payload_json) as MobileServiceOrderDto) : null;
}

export async function saveLocalVanStock(
  companyId: string,
  items: MobileVanStockItemDto[],
): Promise<void> {
  const db = await getOfflineDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM local_van_stock WHERE company_id = ?", [companyId]);
    for (const item of items) {
      const key = `${companyId}:${item.locationId}:${item.productId}`;
      await db.runAsync(
        `INSERT OR REPLACE INTO local_van_stock (key, company_id, payload_json) VALUES (?, ?, ?)`,
        [key, companyId, JSON.stringify(item)],
      );
    }
  });
}

export async function listLocalVanStock(companyId: string): Promise<MobileVanStockItemDto[]> {
  const db = await getOfflineDb();
  const rows = await db.getAllAsync<{ payload_json: string }>(
    `SELECT payload_json FROM local_van_stock WHERE company_id = ?`,
    [companyId],
  );
  return rows.map((r) => JSON.parse(r.payload_json) as MobileVanStockItemDto);
}

export async function saveLocalCatalog(
  companyId: string,
  catalog: {
    products: MobileCatalogProductDto[];
    services: MobileCatalogServiceDto[];
  },
): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_catalog (company_id, products_json, services_json) VALUES (?, ?, ?)`,
    [companyId, JSON.stringify(catalog.products), JSON.stringify(catalog.services)],
  );
}

export async function getLocalCatalog(companyId: string): Promise<{
  products: MobileCatalogProductDto[];
  services: MobileCatalogServiceDto[];
}> {
  const db = await getOfflineDb();
  const row = await db.getFirstAsync<{
    products_json: string;
    services_json: string;
  }>(`SELECT products_json, services_json FROM local_catalog WHERE company_id = ?`, [
    companyId,
  ]);
  if (!row) return { products: [], services: [] };
  return {
    products: JSON.parse(row.products_json) as MobileCatalogProductDto[],
    services: JSON.parse(row.services_json) as MobileCatalogServiceDto[],
  };
}

export type OutboxEntry = {
  clientMutationId: string;
  companyId: string;
  mutation: MobileSyncMutation;
  localFileUri: string | null;
  localFileMime: string | null;
  localFileName: string | null;
  status: "pending" | "failed";
  errorMessage: string | null;
  createdAt: string;
};

export async function enqueueOutboxEntry(input: {
  companyId: string;
  mutation: MobileSyncMutation;
  localFileUri?: string | null;
  localFileMime?: string | null;
  localFileName?: string | null;
}): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO sync_outbox (
      client_mutation_id, company_id, mutation_type, payload_json,
      local_file_uri, local_file_mime, local_file_name, status, error_message, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?)`,
    [
      input.mutation.clientMutationId,
      input.companyId,
      input.mutation.type,
      JSON.stringify(input.mutation),
      input.localFileUri ?? null,
      input.localFileMime ?? null,
      input.localFileName ?? null,
      new Date().toISOString(),
    ],
  );
}

export async function listPendingOutboxEntries(companyId: string): Promise<OutboxEntry[]> {
  const db = await getOfflineDb();
  const rows = await db.getAllAsync<{
    client_mutation_id: string;
    company_id: string;
    payload_json: string;
    local_file_uri: string | null;
    local_file_mime: string | null;
    local_file_name: string | null;
    status: string;
    error_message: string | null;
    created_at: string;
  }>(
    `SELECT * FROM sync_outbox WHERE company_id = ? ORDER BY created_at ASC`,
    [companyId],
  );

  return rows.map((r) => ({
    clientMutationId: r.client_mutation_id,
    companyId: r.company_id,
    mutation: JSON.parse(r.payload_json) as MobileSyncMutation,
    localFileUri: r.local_file_uri,
    localFileMime: r.local_file_mime,
    localFileName: r.local_file_name,
    status: r.status === "failed" ? "failed" : "pending",
    errorMessage: r.error_message,
    createdAt: r.created_at,
  }));
}

export async function removeOutboxEntry(clientMutationId: string): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync("DELETE FROM sync_outbox WHERE client_mutation_id = ?", [
    clientMutationId,
  ]);
}

export async function markOutboxEntryFailed(
  clientMutationId: string,
  errorMessage: string,
): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync(
    `UPDATE sync_outbox SET status = 'failed', error_message = ? WHERE client_mutation_id = ?`,
    [errorMessage, clientMutationId],
  );
}

export async function getSyncMeta(key: string): Promise<string | null> {
  const db = await getOfflineDb();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM sync_meta WHERE key = ?",
    [key],
  );
  return row?.value ?? null;
}

export async function setSyncMeta(key: string, value: string): Promise<void> {
  const db = await getOfflineDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, ?)",
    [key, value],
  );
}

export async function saveLocalAiQuota(
  companyId: string,
  quota: MobileAiQuotaDto,
): Promise<void> {
  await setSyncMeta(`ai_quota:${companyId}`, JSON.stringify(quota));
}

export async function getLocalAiQuota(
  companyId: string,
): Promise<MobileAiQuotaDto | null> {
  const raw = await getSyncMeta(`ai_quota:${companyId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MobileAiQuotaDto;
  } catch {
    return null;
  }
}
