import { ShieldCheck, Wrench } from "lucide-react-native";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Radius, Spacing } from "@/constants/theme";
import { useSession } from "@/features/auth/session-provider";
import { useTheme } from "@/hooks/use-theme";
import { getApiBaseUrl } from "@/lib/env";

export default function SignInScreen() {
  const theme = useTheme();
  const { signIn } = useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!email.trim() || !password) {
      setError("Informe seu e-mail e senha de acesso.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível entrar. Verifique suas credenciais.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Screen edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.hero, { backgroundColor: theme.navy }]}>
            <View style={styles.logoBadge}>
              <Wrench color="#003366" size={28} />
            </View>
            <Text style={styles.brand}>Facila Campo</Text>
            <Text style={styles.subtitle}>
              Ordens de Serviço offline-first • Check-in GPS • Fechamento por Voz IA
            </Text>
          </View>

          <Card style={styles.formCard}>
            <Text style={[styles.formTitle, { color: theme.text }]}>
              Acesso do Técnico
            </Text>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>E-mail</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="tecnico@suaempresa.com.br"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
            </View>

            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Senha</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={theme.textSecondary}
                secureTextEntry
                textContentType="password"
                onSubmitEditing={() => {
                  void handleSubmit();
                }}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
            </View>

            {error ? (
              <View style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}>
                <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text>
              </View>
            ) : null}

            <Button
              label="Entrar no Facila Campo"
              variant="navy"
              loading={loading}
              onPress={() => {
                void handleSubmit();
              }}
            />
          </Card>

          <View style={styles.footer}>
            <ShieldCheck color={theme.primary} size={16} />
            <Text style={[styles.footerText, { color: theme.textSecondary }]}>
              Servidor: {getApiBaseUrl()}
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    padding: Spacing.three,
    justifyContent: "center",
    gap: Spacing.three,
  },
  hero: {
    borderRadius: Radius.sheet,
    padding: Spacing.four,
    alignItems: "center",
    gap: Spacing.two,
  },
  logoBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#B3E5FC",
    alignItems: "center",
    justifyContent: "center",
  },
  brand: {
    color: "#FFFFFF",
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: "#B3E5FC",
    fontSize: 13,
    textAlign: "center",
  },
  formCard: {
    gap: Spacing.three,
  },
  formTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  errorBox: {
    borderRadius: Radius.control,
    padding: Spacing.two + 4,
  },
  errorText: {
    fontSize: 13,
    fontWeight: "600",
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  footerText: {
    fontSize: 12,
  },
});
