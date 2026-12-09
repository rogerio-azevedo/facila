import { getApiBaseUrl } from "@/lib/env";
import { AppError } from "./errors";

export type AuthBridge = {
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<string | null>;
  onUnauthorized: () => void;
};

let authBridge: AuthBridge | null = null;

export function setAuthBridge(bridge: AuthBridge | null) {
  authBridge = bridge;
}

export function getAuthBridge(): AuthBridge | null {
  return authBridge;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  formData?: FormData;
  auth?: boolean;
  timeoutMs?: number;
};

async function performRequest<T>(
  path: string,
  options: RequestOptions,
  allowRetry: boolean,
): Promise<T> {
  const url = `${getApiBaseUrl()}${path}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);

  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (options.auth !== false) {
    const token = authBridge?.getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  if (options.body !== undefined && !options.formData) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.formData
        ? options.formData
        : options.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    if (err instanceof Error && err.name === "AbortError") {
      throw new AppError("timeout", "Tempo limite excedido ao conectar ao servidor.");
    }
    throw new AppError("network", "Sem conexão com o servidor Facila.");
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 401 && options.auth !== false && allowRetry && authBridge) {
    const refreshed = await authBridge.refreshAccessToken();
    if (refreshed) {
      return performRequest<T>(path, options, false);
    }
    authBridge.onUnauthorized();
    throw new AppError("unauthenticated", "Sessão expirada. Entre novamente.", 401);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const serverMessage =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `Erro HTTP ${response.status}`;

    if (response.status === 401) {
      throw new AppError("unauthenticated", serverMessage, 401);
    }
    if (response.status === 403) {
      throw new AppError("forbidden", serverMessage, 403);
    }
    if (response.status === 429) {
      throw new AppError("quota_exceeded", serverMessage, 429);
    }
    if (response.status >= 400 && response.status < 500) {
      throw new AppError("bad_request", serverMessage, response.status);
    }
    throw new AppError("server", serverMessage, response.status);
  }

  return payload as T;
}

export function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return performRequest<T>(path, options, true);
}
