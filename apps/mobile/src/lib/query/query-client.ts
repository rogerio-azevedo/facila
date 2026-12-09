import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import * as Network from "expo-network";
import { AppState, Platform } from "react-native";

import { AppError } from "@/lib/api/errors";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => {
        if (!(error instanceof AppError)) return false;
        return (error.type === "network" || error.type === "timeout") && count < 2;
      },
    },
    mutations: {
      retry: false,
    },
  },
});

export function bindQueryLifecycle() {
  onlineManager.setEventListener((setOnline) => {
    let changed = false;
    const sub = Network.addNetworkStateListener((state) => {
      changed = true;
      setOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!changed) {
          setOnline(state.isConnected !== false && state.isInternetReachable !== false);
        }
      })
      .catch(() => undefined);
    return () => sub.remove();
  });

  if (Platform.OS !== "web") {
    focusManager.setEventListener((setFocused) => {
      const sub = AppState.addEventListener("change", (state) => {
        setFocused(state === "active");
      });
      return () => sub.remove();
    });
  }

  return () => {
    onlineManager.setEventListener(() => () => undefined);
    if (Platform.OS !== "web") {
      focusManager.setEventListener(() => () => undefined);
    }
  };
}
