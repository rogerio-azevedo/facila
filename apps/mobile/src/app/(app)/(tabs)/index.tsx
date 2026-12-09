import type { MobileServiceOrderDto } from "@facila/shared";
import { router } from "expo-router";
import {
  CloudOff,
  MapPin,
  Navigation,
  RefreshCw,
  Wrench,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { PriorityPill, StatusPill } from "@/components/ui/status-pill";
import { Fonts, Radius, Spacing } from "@/constants/theme";
import { useSession } from "@/features/auth/session-provider";
import { useTheme } from "@/hooks/use-theme";
import { useSync } from "@/lib/offline/sync-context";

function openMapsRoute(order: MobileServiceOrderDto) {
  if (order.latitude != null && order.longitude != null) {
    void Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${order.latitude},${order.longitude}`,
    );
    return;
  }
  if (order.addressLabel) {
    void Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.addressLabel)}`,
    );
  }
}

export default function MyDayScreen() {
  const theme = useTheme();
  const { user, company } = useSession();
  const {
    orders,
    isOnline,
    isSyncing,
    pendingCount,
    lastSyncError,
    syncNow,
  } = useSync();

  const [filter, setFilter] = useState<"active" | "completed">("active");

  const filteredOrders = useMemo(() => {
    const isClosed = (s: MobileServiceOrderDto["status"]) =>
      s === "completed" || s === "invoiced" || s === "canceled";
    return orders.filter((o) =>
      filter === "active" ? !isClosed(o.status) : isClosed(o.status),
    );
  }, [filter, orders]);

  return (
    <Screen edges={["top"]}>
      {/* Header Navy da Marca */}
      <View style={[styles.header, { backgroundColor: theme.navy }]}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.greeting}>
              Olá, {user?.name?.split(" ")[0] ?? "Técnico"}
            </Text>
            <Text style={styles.companyLabel}>{company?.name ?? "Facila Campo"}</Text>
          </View>
          <Pressable
            onPress={() => {
              void syncNow(false);
            }}
            style={styles.syncButton}
          >
            <RefreshCw color="#FFFFFF" size={16} />
            <Text style={styles.syncText}>
              {isSyncing ? "Sincronizando..." : "Sincronizar"}
            </Text>
          </Pressable>
        </View>

        {!isOnline || pendingCount > 0 || lastSyncError ? (
          <View
            style={[
              styles.syncBanner,
              {
                backgroundColor: !isOnline
                  ? "rgba(251, 191, 36, 0.2)"
                  : "rgba(179, 229, 252, 0.16)",
              },
            ]}
          >
            {!isOnline ? <CloudOff color="#FBBF24" size={14} /> : null}
            <Text style={styles.syncBannerText}>
              {!isOnline
                ? `Modo Offline ativo — alterações salvas no aparelho (${pendingCount} pendente${pendingCount === 1 ? "" : "s"})`
                : lastSyncError
                  ? `Aviso de sync: ${lastSyncError}`
                  : `${pendingCount} alteraç${pendingCount === 1 ? "ão" : "ões"} na fila para envio`}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Filtro rápido */}
      <View style={styles.filterRow}>
        <Pressable
          onPress={() => setFilter("active")}
          style={[
            styles.filterChip,
            {
              backgroundColor:
                filter === "active" ? theme.primary : theme.surface,
              borderColor: filter === "active" ? theme.primary : theme.border,
            },
          ]}
        >
          <Text
            style={[
              styles.filterText,
              { color: filter === "active" ? "#FFFFFF" : theme.text },
            ]}
          >
            Em Aberto ({orders.filter((o) => !["completed", "invoiced", "canceled"].includes(o.status)).length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setFilter("completed")}
          style={[
            styles.filterChip,
            {
              backgroundColor:
                filter === "completed" ? theme.primary : theme.surface,
              borderColor: filter === "completed" ? theme.primary : theme.border,
            },
          ]}
        >
          <Text
            style={[
              styles.filterText,
              { color: filter === "completed" ? "#FFFFFF" : theme.text },
            ]}
          >
            Concluídas ({orders.filter((o) => ["completed", "invoiced", "canceled"].includes(o.status)).length})
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={filteredOrders}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={() => {
              void syncNow(false);
            }}
            tintColor={theme.primary}
          />
        }
        ListEmptyComponent={
          <Card style={styles.emptyCard}>
            <Wrench color={theme.primary} size={28} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              {filter === "active"
                ? "Nenhuma OS pendente hoje"
                : "Nenhuma OS concluída recentemente"}
            </Text>
            <Text style={[styles.emptyBody, { color: theme.textSecondary }]}>
              Puxe para baixo para atualizar sua agenda com o escritório.
            </Text>
          </Card>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/orders/[id]",
                params: { id: item.id },
              })
            }
          >
            <Card style={styles.orderCard}>
              <View style={styles.orderHeader}>
                <Text
                  style={[
                    styles.orderCode,
                    { color: theme.navy, fontFamily: Fonts.mono },
                  ]}
                >
                  {item.code}
                </Text>
                <View style={styles.badges}>
                  <PriorityPill priority={item.priority} />
                  <StatusPill status={item.status} />
                </View>
              </View>

              <Text style={[styles.orderTitle, { color: theme.text }]}>
                {item.title}
              </Text>
              <Text style={[styles.clientName, { color: theme.textSecondary }]}>
                {item.clientName}
                {item.typeName ? ` • ${item.typeName}` : ""}
              </Text>

              {item.scheduledStartAt ? (
                <Text style={[styles.schedule, { color: theme.primary }]}>
                  Agendada:{" "}
                  {new Intl.DateTimeFormat("pt-BR", {
                    dateStyle: "short",
                    timeStyle: "short",
                  }).format(new Date(item.scheduledStartAt))}
                </Text>
              ) : null}

              {item.addressLabel ? (
                <View style={styles.addressRow}>
                  <MapPin color={theme.textSecondary} size={14} />
                  <Text
                    numberOfLines={2}
                    style={[styles.addressText, { color: theme.textSecondary }]}
                  >
                    {item.addressLabel}
                  </Text>
                </View>
              ) : null}

              <View style={styles.cardActions}>
                <Button
                  label="Abrir OS"
                  size="sm"
                  variant="primary"
                  style={styles.flex}
                  onPress={() =>
                    router.push({
                      pathname: "/orders/[id]",
                      params: { id: item.id },
                    })
                  }
                />
                {item.addressLabel || item.latitude != null ? (
                  <Button
                    label="Rota"
                    size="sm"
                    variant="outline"
                    icon={Navigation}
                    onPress={() => openMapsRoute(item)}
                  />
                ) : null}
              </View>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three,
    gap: Spacing.two,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  greeting: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
  },
  companyLabel: {
    color: "#B3E5FC",
    fontSize: 12,
    fontWeight: "600",
  },
  syncButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.pill,
  },
  syncText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  syncBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.control,
  },
  syncBannerText: {
    color: "#FFFFFF",
    fontSize: 12,
    flex: 1,
  },
  filterRow: {
    flexDirection: "row",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 2,
  },
  filterChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: "center",
  },
  filterText: {
    fontSize: 13,
    fontWeight: "700",
  },
  listContent: {
    padding: Spacing.three,
    paddingTop: 4,
    gap: Spacing.three,
    paddingBottom: 32,
  },
  orderCard: {
    gap: Spacing.two,
  },
  orderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  orderCode: {
    fontSize: 14,
    fontWeight: "800",
  },
  badges: {
    flexDirection: "row",
    gap: 6,
  },
  orderTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  clientName: {
    fontSize: 13,
    fontWeight: "500",
  },
  schedule: {
    fontSize: 12,
    fontWeight: "700",
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  addressText: {
    fontSize: 12,
    flex: 1,
  },
  cardActions: {
    flexDirection: "row",
    gap: Spacing.two,
    marginTop: 4,
  },
  flex: { flex: 1 },
  emptyCard: {
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.four,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
  },
  emptyBody: {
    fontSize: 13,
    textAlign: "center",
  },
});
