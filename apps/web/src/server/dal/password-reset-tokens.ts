import "server-only";

import { and, eq, gt, isNull } from "drizzle-orm";

import { hashOpaqueToken } from "@/server/auth/tokens";
import { db, type DbTransaction } from "@/server/db";
import { passwordResetTokens } from "@/server/db/schema";

function dbOrTx(tx?: DbTransaction) {
  return tx ?? db;
}

export type PasswordResetTokenRecord = typeof passwordResetTokens.$inferSelect;

export async function revokeActivePasswordResetTokensForUserInternal(
  userId: string,
  tx?: DbTransaction,
) {
  await dbOrTx(tx)
    .update(passwordResetTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(passwordResetTokens.userId, userId),
        isNull(passwordResetTokens.usedAt),
        isNull(passwordResetTokens.revokedAt),
      ),
    );
}

export async function createPasswordResetTokenInternal(
  input: {
    userId: string;
    tokenHash: string;
    requestedByUserId?: string | null;
    expiresAt: Date;
  },
  tx?: DbTransaction,
): Promise<PasswordResetTokenRecord> {
  const [created] = await dbOrTx(tx)
    .insert(passwordResetTokens)
    .values({
      userId: input.userId,
      tokenHash: input.tokenHash,
      requestedByUserId: input.requestedByUserId ?? null,
      expiresAt: input.expiresAt,
    })
    .returning();

  return created!;
}

export async function findValidPasswordResetTokenByRawToken(
  rawToken: string,
  tx?: DbTransaction,
): Promise<PasswordResetTokenRecord | undefined> {
  const tokenHash = hashOpaqueToken(rawToken);
  return dbOrTx(tx).query.passwordResetTokens.findFirst({
    where: and(
      eq(passwordResetTokens.tokenHash, tokenHash),
      isNull(passwordResetTokens.usedAt),
      isNull(passwordResetTokens.revokedAt),
      gt(passwordResetTokens.expiresAt, new Date()),
    ),
  });
}

/**
 * Consome o token de recuperação de forma atômica (uso único sob concorrência).
 */
export async function consumePasswordResetTokenByRawTokenAtomic(
  rawToken: string,
  tx: DbTransaction,
): Promise<PasswordResetTokenRecord | undefined> {
  const tokenHash = hashOpaqueToken(rawToken);
  const now = new Date();
  const [consumed] = await tx
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        isNull(passwordResetTokens.usedAt),
        isNull(passwordResetTokens.revokedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .returning();

  return consumed;
}
