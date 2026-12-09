import type { MobileAuthUser, MobileCompanyOption } from "@facila/shared";
import * as SecureStore from "expo-secure-store";

const REFRESH_TOKEN_KEY = "facila.mobile.refreshToken";
const SESSION_META_KEY = "facila.mobile.sessionMeta";
const BIOMETRIC_ENABLED_KEY = "facila.mobile.biometricEnabled";

export type StoredSessionMeta = {
  user: MobileAuthUser;
  company: MobileCompanyOption;
  companies: MobileCompanyOption[];
};

export async function saveStoredRefreshToken(refreshToken: string): Promise<void> {
  await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
}

export async function loadStoredRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function saveStoredSessionMeta(meta: StoredSessionMeta): Promise<void> {
  await SecureStore.setItemAsync(SESSION_META_KEY, JSON.stringify(meta));
}

export async function loadStoredSessionMeta(): Promise<StoredSessionMeta | null> {
  const raw = await SecureStore.getItemAsync(SESSION_META_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredSessionMeta;
  } catch {
    return null;
  }
}

export async function clearStoredSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(SESSION_META_KEY),
  ]);
}

export async function getBiometricLockEnabled(): Promise<boolean> {
  const value = await SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY);
  return value === "true";
}

export async function setBiometricLockEnabled(enabled: boolean): Promise<void> {
  await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, enabled ? "true" : "false");
}
