import type { ServiceOrderPriority, ServiceOrderStatus } from "@facila/shared";
import { StyleSheet, Text, View } from "react-native";

import { Radius } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

export const STATUS_LABELS: Record<ServiceOrderStatus, string> = {
  open: "Aberta",
  quote_pending: "Em Orçamento",
  scheduled: "Agendada",
  en_route: "A Caminho",
  in_progress: "Em Execução",
  awaiting_parts: "Aguard. Peças",
  awaiting_approval: "Aguard. Aprovação",
  completed: "Concluída",
  invoiced: "Faturada",
  canceled: "Cancelada",
};

export const PRIORITY_LABELS: Record<ServiceOrderPriority, string> = {
  low: "Baixa",
  normal: "Normal",
  high: "Alta",
  urgent: "Urgente",
};

export function StatusPill({ status }: { status: ServiceOrderStatus }) {
  const theme = useTheme();
  let bg: string = theme.primaryMuted;
  let fg: string = theme.primaryText;

  if (status === "completed" || status === "invoiced") {
    bg = theme.successSoft;
    fg = theme.success;
  } else if (
    status === "quote_pending" ||
    status === "awaiting_parts" ||
    status === "awaiting_approval"
  ) {
    bg = theme.warningSoft;
    fg = theme.warning;
  } else if (status === "canceled") {
    bg = theme.dangerSoft;
    fg = theme.danger;
  }

  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color: fg }]}>{STATUS_LABELS[status]}</Text>
    </View>
  );
}

export function PriorityPill({ priority }: { priority: ServiceOrderPriority }) {
  const theme = useTheme();
  const bg =
    priority === "urgent"
      ? theme.dangerSoft
      : priority === "high"
        ? theme.warningSoft
        : theme.backgroundElement;
  const fg =
    priority === "urgent"
      ? theme.danger
      : priority === "high"
        ? theme.warning
        : theme.textSecondary;

  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Text style={[styles.text, { color: fg }]}>{PRIORITY_LABELS[priority]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
});
