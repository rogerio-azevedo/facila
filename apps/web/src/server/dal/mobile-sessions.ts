import "server-only";

import { and, desc, eq, gt, isNull } from "drizzle-orm";

import { db, type DbTransaction } from "@/server/db";
import { mobileSessions } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type MobileSessionRecord = typeof mobileSessions.$inferSelect;

export async function createMobileSessionRecord(
  input: {
    userId: string;
    companyId: string;
    deviceName?: string | null;
    platform: "ios" | "android" | "web";
    appVersion?: string | null;
    refreshTokenHash: string;
    expoPushToken?: string | null;
    expiresAt: Date;
  },
  tx?: DbTransaction,
): Promise<MobileSessionRecord> {
  const [created] = await dbOrTx(tx)
    .insert(mobileSessions)
    .values({
      userId: input.userId,
      companyId: input.companyId,
      deviceName: input.deviceName ?? null,
      platform: input.platform,
      appVersion: input.appVersion ?? null,
      refreshTokenHash: input.refreshTokenHash,
      expoPushToken: input.expoPushToken ?? null,
      expiresAt: input.expiresAt,
    })
    .returning();

  return created!;
}

export async function findActiveMobileSessionByRefreshHash(
  refreshTokenHash: string,
  tx?: DbTransaction,
): Promise<MobileSessionRecord | undefined> {
  return dbOrTx(tx).query.mobileSessions.findFirst({
    where: and(
      eq(mobileSessions.refreshTokenHash, refreshTokenHash),
      isNull(mobileSessions.revokedAt),
      gt(mobileSessions.expiresAt, new Date()),
    ),
  });
}

export async function findActiveMobileSessionById(
  sessionId: string,
  tx?: DbTransaction,
): Promise<MobileSessionRecord | undefined> {
  return dbOrTx(tx).query.mobileSessions.findFirst({
    where: and(
      eq(mobileSessions.id, sessionId),
      isNull(mobileSessions.revokedAt),
      gt(mobileSessions.expiresAt, new Date()),
    ),
  });
}

export async function rotateMobileSessionRecord(
  sessionId: string,
  patch: {
    refreshTokenHash: string;
    companyId?: string;
    deviceName?: string | null;
    appVersion?: string | null;
    expoPushToken?: string | null;
    expiresAt: Date;
  },
  tx?: DbTransaction,
): Promise<MobileSessionRecord | undefined> {
  const [updated] = await dbOrTx(tx)
    .update(mobileSessions)
    .set({
      refreshTokenHash: patch.refreshTokenHash,
      ...(patch.companyId ? { companyId: patch.companyId } : {}),
      ...(patch.deviceName !== undefined ? { deviceName: patch.deviceName } : {}),
      ...(patch.appVersion !== undefined ? { appVersion: patch.appVersion } : {}),
      ...(patch.expoPushToken !== undefined ? { expoPushToken: patch.expoPushToken } : {}),
      expiresAt: patch.expiresAt,
      lastUsedAt: new Date(),
    })
    .where(and(eq(mobileSessions.id, sessionId), isNull(mobileSessions.revokedAt)))
    .returning();

  return updated;
}

export async function touchMobileSessionSync(
  sessionId: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(mobileSessions)
    .set({
      lastSyncAt: new Date(),
      lastUsedAt: new Date(),
    })
    .where(eq(mobileSessions.id, sessionId));
}

export async function revokeMobileSessionById(
  sessionId: string,
  userId: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(mobileSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(mobileSessions.id, sessionId), eq(mobileSessions.userId, userId)));
}

export async function revokeMobileSessionByRefreshHash(
  refreshTokenHash: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(mobileSessions)
    .set({ revokedAt: new Date() })
    .where(eq(mobileSessions.refreshTokenHash, refreshTokenHash));
}

export async function revokeMobileSessionsForUserInCompany(
  userId: string,
  companyId: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(mobileSessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(mobileSessions.userId, userId),
        eq(mobileSessions.companyId, companyId),
        isNull(mobileSessions.revokedAt),
      ),
    );
}

export async function revokeAllMobileSessionsForUser(
  userId: string,
  tx?: DbTransaction,
): Promise<void> {
  await dbOrTx(tx)
    .update(mobileSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(mobileSessions.userId, userId), isNull(mobileSessions.revokedAt)));
}

export async function listMobileSessionsForCompany(
  companyId: string,
  tx?: DbTransaction,
): Promise<MobileSessionRecord[]> {
  return dbOrTx(tx)
    .select()
    .from(mobileSessions)
    .where(and(eq(mobileSessions.companyId, companyId), isNull(mobileSessions.revokedAt)))
    .orderBy(desc(mobileSessions.lastUsedAt))
    .limit(50);
}
