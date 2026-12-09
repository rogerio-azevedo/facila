import type {
  MobileAuthResponse,
  MobileAuthUser,
  MobileCompanyOption,
} from "@facila/shared";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as LocalAuthentication from "expo-local-authentication";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";

import { apiRequest, setAuthBridge } from "@/lib/api/client";
import { AppError } from "@/lib/api/errors";
import {
  clearStoredSession,
  getBiometricLockEnabled,
  loadStoredRefreshToken,
  loadStoredSessionMeta,
  saveStoredRefreshToken,
  saveStoredSessionMeta,
  setBiometricLockEnabled,
} from "./session-storage";

export type SessionStatus = "restoring" | "signedOut" | "signedIn" | "recovery";

type SessionContextValue = {
  status: SessionStatus;
  user: MobileAuthUser | null;
  company: MobileCompanyOption | null;
  companies: MobileCompanyOption[];
  recoveryMessage: string | null;
  biometricEnabled: boolean;
  signIn: (email: string, password: string, companyId?: string) => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  signOut: () => Promise<void>;
  retry: () => Promise<void>;
  toggleBiometric: (next: boolean) => Promise<boolean>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("restoring");
  const [user, setUser] = useState<MobileAuthUser | null>(null);
  const [company, setCompany] = useState<MobileCompanyOption | null>(null);
  const [companies, setCompanies] = useState<MobileCompanyOption[]>([]);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);
  const [biometricEnabled, setBiometricEnabledState] = useState(false);

  const accessTokenRef = useRef<string | null>(null);
  const refreshTokenRef = useRef<string | null>(null);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const applyAuthResponse = useCallback(async (auth: MobileAuthResponse) => {
    accessTokenRef.current = auth.accessToken;
    refreshTokenRef.current = auth.refreshToken;
    await Promise.all([
      saveStoredRefreshToken(auth.refreshToken),
      saveStoredSessionMeta({
        user: auth.user,
        company: auth.company,
        companies: auth.companies,
      }),
    ]);
    setUser(auth.user);
    setCompany(auth.company);
    setCompanies(auth.companies);
    setRecoveryMessage(null);
    setStatus("signedIn");
  }, []);

  const signOut = useCallback(async () => {
    const rt = refreshTokenRef.current;
    accessTokenRef.current = null;
    refreshTokenRef.current = null;
    try {
      if (rt) {
        await apiRequest("/api/mobile/v1/auth/logout", {
          method: "POST",
          body: { refreshToken: rt },
          auth: false,
          timeoutMs: 8_000,
        });
      }
    } catch {
      // Logout local sempre conclui mesmo offline
    }
    await clearStoredSession();
    setUser(null);
    setCompany(null);
    setCompanies([]);
    setRecoveryMessage(null);
    setStatus("signedOut");
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    if (refreshPromiseRef.current) return refreshPromiseRef.current;
    const rt = refreshTokenRef.current ?? (await loadStoredRefreshToken());
    if (!rt) return null;

    const promise = (async () => {
      try {
        const res = await apiRequest<MobileAuthResponse>("/api/mobile/v1/auth/refresh", {
          method: "POST",
          auth: false,
          body: {
            refreshToken: rt,
            deviceName: Device.modelName ?? Device.deviceName ?? "Mobile",
            appVersion: Constants.expoConfig?.version ?? "1.0.0",
          },
        });
        await applyAuthResponse(res);
        return res.accessToken;
      } catch (err) {
        if (err instanceof AppError && err.type === "unauthenticated") {
          return null;
        }
        throw err;
      } finally {
        refreshPromiseRef.current = null;
      }
    })();

    refreshPromiseRef.current = promise;
    return promise;
  }, [applyAuthResponse]);

  const restoreSession = useCallback(async () => {
    setStatus("restoring");
    setRecoveryMessage(null);
    try {
      const [storedRefresh, storedMeta, bio] = await Promise.all([
        loadStoredRefreshToken(),
        loadStoredSessionMeta(),
        getBiometricLockEnabled(),
      ]);
      setBiometricEnabledState(bio);

      if (!storedRefresh) {
        setStatus("signedOut");
        return;
      }

      if (bio) {
        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const isEnrolled = await LocalAuthentication.isEnrolledAsync();
        if (hasHardware && isEnrolled) {
          const authRes = await LocalAuthentication.authenticateAsync({
            promptMessage: "Desbloquear Facila Campo",
            cancelLabel: "Cancelar",
          });
          if (!authRes.success) {
            setRecoveryMessage("Autenticação biométrica cancelada. Tente novamente.");
            setStatus("recovery");
            return;
          }
        }
      }

      refreshTokenRef.current = storedRefresh;

      // Offline-first: se temos metadados salvos localmente, permite entrar mesmo sem internet
      try {
        const token = await refreshAccessToken();
        if (!token) {
          await clearStoredSession();
          setStatus("signedOut");
        }
      } catch (err) {
        if (
          err instanceof AppError &&
          (err.type === "network" || err.type === "timeout") &&
          storedMeta
        ) {
          setUser(storedMeta.user);
          setCompany(storedMeta.company);
          setCompanies(storedMeta.companies);
          setStatus("signedIn");
          return;
        }
        setRecoveryMessage(
          err instanceof Error
            ? err.message
            : "Não foi possível restaurar sua sessão.",
        );
        setStatus("recovery");
      }
    } catch {
      setStatus("signedOut");
    }
  }, [refreshAccessToken]);

  useEffect(() => {
    setAuthBridge({
      getAccessToken: () => accessTokenRef.current,
      refreshAccessToken,
      onUnauthorized: () => {
        void signOut();
      },
    });
    return () => setAuthBridge(null);
  }, [refreshAccessToken, signOut]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void restoreSession();
    }, 0);
    return () => clearTimeout(timer);
  }, [restoreSession]);

  const signIn = useCallback(
    async (email: string, password: string, companyId?: string) => {
      const platform =
        Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";
      const res = await apiRequest<MobileAuthResponse>("/api/mobile/v1/auth/login", {
        method: "POST",
        auth: false,
        body: {
          email: email.trim().toLowerCase(),
          password,
          companyId: companyId ?? null,
          platform,
          deviceName: Device.modelName ?? Device.deviceName ?? "Dispositivo",
          appVersion: Constants.expoConfig?.version ?? "1.0.0",
        },
      });
      await applyAuthResponse(res);
    },
    [applyAuthResponse],
  );

  const switchCompany = useCallback(
    async (nextCompanyId: string) => {
      const rt = refreshTokenRef.current ?? (await loadStoredRefreshToken());
      if (!rt) throw new AppError("unauthenticated", "Sessão indisponível.");
      const res = await apiRequest<MobileAuthResponse>("/api/mobile/v1/auth/refresh", {
        method: "POST",
        auth: false,
        body: {
          refreshToken: rt,
          companyId: nextCompanyId,
          deviceName: Device.modelName ?? Device.deviceName ?? "Dispositivo",
          appVersion: Constants.expoConfig?.version ?? "1.0.0",
        },
      });
      await applyAuthResponse(res);
    },
    [applyAuthResponse],
  );

  const toggleBiometric = useCallback(async (next: boolean) => {
    if (next) {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const isEnrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !isEnrolled) {
        return false;
      }
      const check = await LocalAuthentication.authenticateAsync({
        promptMessage: "Ativar desbloqueio biométrico",
      });
      if (!check.success) return false;
    }
    await setBiometricLockEnabled(next);
    setBiometricEnabledState(next);
    return true;
  }, []);

  return (
    <SessionContext.Provider
      value={{
        status,
        user,
        company,
        companies,
        recoveryMessage,
        biometricEnabled,
        signIn,
        switchCompany,
        signOut,
        retry: restoreSession,
        toggleBiometric,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession precisa estar dentro de SessionProvider.");
  }
  return ctx;
}
