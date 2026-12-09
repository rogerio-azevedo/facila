import { QueryClientProvider } from "@tanstack/react-query";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { StyleSheet, Text, useColorScheme, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Screen } from "@/components/ui/screen";
import { Colors, Spacing } from "@/constants/theme";
import { SessionProvider, useSession } from "@/features/auth/session-provider";
import { SyncProvider } from "@/lib/offline/sync-context";
import { bindQueryLifecycle, queryClient } from "@/lib/query/query-client";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <SyncProvider>
          <RootNavigator />
        </SyncProvider>
      </SessionProvider>
    </QueryClientProvider>
  );
}

function RootNavigator() {
  const colorScheme = useColorScheme();
  const { status, recoveryMessage, retry, signOut } = useSession();

  useEffect(() => bindQueryLifecycle(), []);

  const ready = status !== "restoring";

  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) return null;

  if (status === "recovery") {
    return (
      <Screen style={styles.recoveryWrap}>
        <Text style={styles.recoveryTitle}>Sessão indisponível</Text>
        <Text style={styles.recoveryBody}>
          {recoveryMessage || "Não foi possível validar sua sessão agora."}
        </Text>
        <View style={styles.recoveryActions}>
          <Button
            label="Tentar novamente"
            onPress={() => {
              void retry();
            }}
          />
          <Button
            label="Sair da conta"
            variant="ghost"
            onPress={() => {
              void signOut();
            }}
          />
        </View>
      </Screen>
    );
  }

  const signedIn = status === "signedIn";
  const palette = colorScheme === "dark" ? Colors.dark : Colors.light;
  const baseTheme = colorScheme === "dark" ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.surface,
      text: palette.text,
      border: palette.border,
    },
  };

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  recoveryWrap: {
    justifyContent: "center",
    padding: Spacing.four,
    gap: Spacing.three,
  },
  recoveryTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: "#003366",
    textAlign: "center",
  },
  recoveryBody: {
    fontSize: 14,
    color: "#5A6B7C",
    textAlign: "center",
  },
  recoveryActions: {
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
});
