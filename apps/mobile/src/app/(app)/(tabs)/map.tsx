import { router } from "expo-router";
import { MapPin, Navigation } from "lucide-react-native";
import { FlatList, Linking, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { StatusPill } from "@/components/ui/status-pill";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useSync } from "@/lib/offline/sync-context";

export default function RouteMapScreen() {
  const theme = useTheme();
  const { orders } = useSync();

  const routeOrders = orders
    .filter((o) => !["completed", "invoiced", "canceled"].includes(o.status))
    .sort((a, b) => {
      const ta = a.scheduledStartAt ? new Date(a.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
      const tb = b.scheduledStartAt ? new Date(b.scheduledStartAt).getTime() : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });

  return (
    <Screen edges={["top"]}>
      <View style={[styles.header, { backgroundColor: theme.navy }]}>
        <Text style={styles.title}>Rota do Dia ({routeOrders.length})</Text>
        <Text style={styles.subtitle}>
          Atendimentos ordenados por horário com navegação 1-toque no Google Maps ou Waze
        </Text>
      </View>

      <FlatList
        data={routeOrders}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Card style={styles.empty}>
            <MapPin color={theme.primary} size={28} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              Nenhum deslocamento pendente na sua rota de hoje.
            </Text>
          </Card>
        }
        renderItem={({ item, index }) => (
          <Card style={styles.stopCard}>
            <View style={styles.stopTop}>
              <View style={[styles.stopBadge, { backgroundColor: theme.navy }]}>
                <Text style={styles.stopNumber}>{index + 1}</Text>
              </View>
              <View style={styles.stopInfo}>
                <Text style={[styles.stopTitle, { color: theme.text }]}>
                  {item.code} — {item.clientName}
                </Text>
                <Text style={[styles.stopSub, { color: theme.textSecondary }]}>
                  {item.addressLabel || "Endereço não cadastrado"}
                </Text>
              </View>
              <StatusPill status={item.status} />
            </View>

            <View style={styles.actions}>
              <Button
                label="Google Maps"
                size="sm"
                variant="primary"
                icon={Navigation}
                style={styles.flex}
                disabled={!item.addressLabel && item.latitude == null}
                onPress={() => {
                  const dest =
                    item.latitude != null && item.longitude != null
                      ? `${item.latitude},${item.longitude}`
                      : encodeURIComponent(item.addressLabel || "");
                  void Linking.openURL(
                    `https://www.google.com/maps/dir/?api=1&destination=${dest}`,
                  );
                }}
              />
              <Button
                label="Waze"
                size="sm"
                variant="tonal"
                style={styles.flex}
                disabled={!item.addressLabel && item.latitude == null}
                onPress={() => {
                  const url =
                    item.latitude != null && item.longitude != null
                      ? `https://waze.com/ul?ll=${item.latitude},${item.longitude}&navigate=yes`
                      : `https://waze.com/ul?q=${encodeURIComponent(item.addressLabel || "")}&navigate=yes`;
                  void Linking.openURL(url);
                }}
              />
              <Button
                label="Abrir"
                size="sm"
                variant="outline"
                onPress={() =>
                  router.push({ pathname: "/orders/[id]", params: { id: item.id } })
                }
              />
            </View>
          </Card>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    padding: Spacing.three,
    gap: 4,
  },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  subtitle: { color: "#B3E5FC", fontSize: 12 },
  list: { padding: Spacing.three, gap: Spacing.three, paddingBottom: 32 },
  stopCard: { gap: Spacing.two + 4 },
  stopTop: { flexDirection: "row", alignItems: "flex-start", gap: Spacing.two },
  stopBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  stopNumber: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  stopInfo: { flex: 1, gap: 2 },
  stopTitle: { fontSize: 14, fontWeight: "700" },
  stopSub: { fontSize: 12 },
  actions: { flexDirection: "row", gap: Spacing.two },
  flex: { flex: 1 },
  empty: { alignItems: "center", paddingVertical: Spacing.four, gap: Spacing.two },
  emptyText: { fontSize: 13, textAlign: "center" },
});
