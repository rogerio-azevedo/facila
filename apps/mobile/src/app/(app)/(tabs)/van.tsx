import { Boxes, Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { FlatList, StyleSheet, Text, TextInput, View } from "react-native";

import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { Fonts, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useSync } from "@/lib/offline/sync-context";

export default function VanStockScreen() {
  const theme = useTheme();
  const { vanStock } = useSync();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vanStock;
    return vanStock.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.locationName.toLowerCase().includes(q),
    );
  }, [query, vanStock]);

  const totalUnits = vanStock.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Screen edges={["top"]}>
      <View style={[styles.header, { backgroundColor: theme.navy }]}>
        <Text style={styles.title}>Minha Viatura (Estoque)</Text>
        <Text style={styles.subtitle}>
          {vanStock.length} SKUs carregados • {totalUnits.toLocaleString("pt-BR")} unidades disponíveis offline
        </Text>
      </View>

      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Search color={theme.textSecondary} size={16} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar por nome ou SKU..."
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
          />
        </View>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => `${item.locationId}:${item.productId}`}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Card style={styles.empty}>
            <Boxes color={theme.primary} size={28} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Nenhum saldo vinculado à sua viatura
            </Text>
            <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
              Peça ao almoxarifado para transferir peças para o estoque da sua viatura no Facila Web.
            </Text>
          </Card>
        }
        renderItem={({ item }) => (
          <Card style={styles.rowCard}>
            <View style={styles.rowTop}>
              <View style={styles.rowInfo}>
                <Text style={[styles.name, { color: theme.text }]}>{item.name}</Text>
                <Text
                  style={[
                    styles.meta,
                    { color: theme.textSecondary, fontFamily: Fonts.mono },
                  ]}
                >
                  SKU {item.sku} • {item.locationName}
                  {item.trackSerial ? " • Controla Serial" : ""}
                </Text>
              </View>
              <View style={[styles.qtyBox, { backgroundColor: theme.primaryMuted }]}>
                <Text style={[styles.qtyValue, { color: theme.navy }]}>
                  {item.quantity}
                </Text>
                <Text style={[styles.qtyUnit, { color: theme.primaryText }]}>
                  {item.unit}
                </Text>
              </View>
            </View>
          </Card>
        )}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { padding: Spacing.three, gap: 4 },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  subtitle: { color: "#B3E5FC", fontSize: 12 },
  searchWrap: { padding: Spacing.three, paddingBottom: Spacing.two },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14 },
  list: { padding: Spacing.three, paddingTop: 4, gap: Spacing.two + 2, paddingBottom: 32 },
  rowCard: { padding: Spacing.three - 2 },
  rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rowInfo: { flex: 1, gap: 4 },
  name: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 11 },
  qtyBox: {
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.control,
    alignItems: "center",
  },
  qtyValue: { fontSize: 16, fontWeight: "800" },
  qtyUnit: { fontSize: 10, fontWeight: "700" },
  empty: { alignItems: "center", paddingVertical: Spacing.four, gap: Spacing.two },
  emptyTitle: { fontSize: 15, fontWeight: "700" },
  emptySub: { fontSize: 12, textAlign: "center" },
});
