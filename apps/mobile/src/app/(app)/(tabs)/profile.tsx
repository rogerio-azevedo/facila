import {
  Building2,
  Fingerprint,
  LogOut,
  Mic,
  RefreshCw,
} from "lucide-react-native";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Spacing } from "@/constants/theme";
import { useSession } from "@/features/auth/session-provider";
import { useTheme } from "@/hooks/use-theme";
import { useSync } from "@/lib/offline/sync-context";

export default function ProfileScreen() {
  const theme = useTheme();
  const {
    user,
    company,
    companies,
    biometricEnabled,
    toggleBiometric,
    switchCompany,
    signOut,
  } = useSession();
  const { isOnline, isSyncing, lastSyncAt, pendingCount, aiQuota, syncNow } = useSync();

  return (
    <Screen edges={["top"]}>
      <View style={[styles.header, { backgroundColor: theme.navy }]}>
        <Text style={styles.title}>{user?.name || "Técnico de Campo"}</Text>
        <Text style={styles.subtitle}>{user?.email}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Building2 color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Empresa Ativa
            </Text>
          </View>
          <Text style={[styles.bold, { color: theme.navy }]}>
            {company?.name ?? "—"} ({company?.role})
          </Text>

          {companies.length > 1 ? (
            <View style={styles.companyList}>
              {companies
                .filter((c) => c.id !== company?.id)
                .map((c) => (
                  <Button
                    key={c.id}
                    label={`Trocar para ${c.name}`}
                    variant="outline"
                    size="sm"
                    onPress={() => {
                      void switchCompany(c.id);
                    }}
                  />
                ))}
            </View>
          ) : null}
        </Card>

        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <RefreshCw color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Sincronização Offline-First
            </Text>
          </View>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            Conexão: {isOnline ? "Online" : "Offline"} • Fila pendente: {pendingCount}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            Último sync:{" "}
            {lastSyncAt
              ? new Intl.DateTimeFormat("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(lastSyncAt))
              : "Ainda não sincronizado"}
          </Text>
          <Button
            label={isSyncing ? "Sincronizando..." : "Forçar Sincronização Completa"}
            variant="tonal"
            loading={isSyncing}
            onPress={() => {
              void syncNow(true);
            }}
          />
        </Card>

        {aiQuota ? (
          <Card style={styles.card}>
            <View style={styles.sectionHeader}>
              <Mic color={theme.primary} size={18} />
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                IA por Voz (Gemini)
              </Text>
            </View>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              Modelo: {aiQuota.model} • Modo:{" "}
              {aiQuota.mode === "byok" ? "Chave Própria (BYOK)" : "Incluído no Facila"}
            </Text>
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              Uso no mês: {aiQuota.usedThisMonth}
              {aiQuota.monthlyLimit != null ? ` / ${aiQuota.monthlyLimit}` : " (ilimitado)"}
            </Text>
          </Card>
        ) : null}

        <Card style={styles.rowBetween}>
          <View style={styles.sectionHeader}>
            <Fingerprint color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Desbloqueio por Biometria
            </Text>
          </View>
          <Switch
            value={biometricEnabled}
            onValueChange={(next) => {
              void toggleBiometric(next);
            }}
            trackColor={{ true: theme.primary, false: theme.border }}
          />
        </Card>

        <Button
          label="Sair da conta"
          variant="danger"
          icon={LogOut}
          onPress={() => {
            void signOut();
          }}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: Spacing.three, gap: 4 },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  subtitle: { color: "#B3E5FC", fontSize: 13 },
  content: { padding: Spacing.three, gap: Spacing.three, paddingBottom: 40 },
  card: { gap: Spacing.two },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  bold: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 13 },
  companyList: { gap: Spacing.two, marginTop: 4 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
});
