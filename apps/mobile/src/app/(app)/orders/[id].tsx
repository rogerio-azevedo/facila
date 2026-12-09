import type {
  MobileServiceOrderDto,
  ServiceOrderStatus,
  VoiceCloseAiResult,
} from "@facila/shared";
import {
  AudioModule,
  RecordingPresets,
  useAudioRecorder,
} from "expo-audio";
import * as Haptics from "expo-haptics";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Image as ImageIcon,
  MessageCircle,
  Mic,
  Navigation,
  Package,
  PenTool,
  QrCode,
  Sparkles,
  Square,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { BarcodeScannerModal } from "@/components/ui/barcode-scanner-modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Screen } from "@/components/ui/screen";
import { SignaturePad } from "@/components/ui/signature-pad";
import { PriorityPill, StatusPill } from "@/components/ui/status-pill";
import { Fonts, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { apiRequest } from "@/lib/api/client";
import { useSync } from "@/lib/offline/sync-context";
import { generateClientMutationId } from "@/lib/offline/sync-engine";
import { pickFieldPhoto } from "@/lib/offline/upload-media";

export default function ServiceOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const {
    orders,
    catalog,
    isOnline,
    enqueueAndOptimisticallyUpdate,
  } = useSync();

  const order = useMemo(
    () => orders.find((o) => o.id === id) ?? null,
    [id, orders],
  );

  // Estado local do laudo e formulários
  const [techReport, setTechReport] = useState(order?.technicalReport ?? "");
  const [customerSummary, setCustomerSummary] = useState(
    order?.customerSummary ?? "",
  );
  const [signerName, setSignerName] = useState(order?.customerSignedByName ?? "");
  const [showSignature, setShowSignature] = useState(false);

  // Novo item / peça + leitor de serial QR/Barcode
  const [itemDesc, setItemDesc] = useState("");
  const [itemQty, setItemQty] = useState("1");
  const [itemSerial, setItemSerial] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Gravação por voz (Gemini IA)
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzingVoice, setIsAnalyzingVoice] = useState(false);
  const [voiceResult, setVoiceResult] = useState<VoiceCloseAiResult | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  if (!order) {
    return (
      <Screen edges={["top"]} style={styles.notFoundWrap}>
        <Text style={[styles.notFoundText, { color: theme.text }]}>
          Ordem de serviço não encontrada no dispositivo.
        </Text>
        <Button label="Voltar" onPress={() => router.back()} />
      </Screen>
    );
  }

  const isReadOnly = order.status === "invoiced" || order.status === "canceled";

  async function handleTransition(nextStatus: ServiceOrderStatus, captureGps = false) {
    if (!order) return;
    setBusyAction(true);
    try {
      let latitude: number | null = null;
      let longitude: number | null = null;
      if (captureGps) {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.granted) {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          latitude = loc.coords.latitude;
          longitude = loc.coords.longitude;
        }
      }

      const nowIso = new Date().toISOString();
      const optimistic: MobileServiceOrderDto = {
        ...order,
        status: nextStatus,
        updatedAt: nowIso,
        enRouteAt: nextStatus === "en_route" ? (order.enRouteAt ?? nowIso) : order.enRouteAt,
        checkedInAt:
          nextStatus === "in_progress" ? (order.checkedInAt ?? nowIso) : order.checkedInAt,
        completedAt: nextStatus === "completed" ? nowIso : order.completedAt,
      };

      await enqueueAndOptimisticallyUpdate({
        mutation: {
          clientMutationId: generateClientMutationId(),
          type: "transition_status",
          serviceOrderId: order.id,
          nextStatus,
          latitude,
          longitude,
          occurredAt: nowIso,
        },
        optimisticOrder: optimistic,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Alert.alert(
        "Erro",
        err instanceof Error ? err.message : "Não foi possível alterar o status.",
      );
    } finally {
      setBusyAction(false);
    }
  }

  async function handleChecklistTap(
    checklistId: string,
    itemId: string,
    nextStatus: "ok" | "fail" | "na",
  ) {
    if (!order || isReadOnly) return;
    const nowIso = new Date().toISOString();
    const optimisticChecklists = order.checklists.map((cl) => {
      if (cl.id !== checklistId) return cl;
      const items = cl.items.map((it) =>
        it.id === itemId ? { ...it, status: nextStatus, answeredAt: nowIso } : it,
      );
      return {
        ...cl,
        items,
        completedCount: items.filter((i) => i.status !== "pending").length,
        hasNonConformity: items.some((i) => i.status === "fail"),
        updatedAt: nowIso,
      };
    });

    await enqueueAndOptimisticallyUpdate({
      mutation: {
        clientMutationId: generateClientMutationId(),
        type: "update_checklist_item",
        serviceOrderId: order.id,
        checklistId,
        itemId,
        status: nextStatus,
        occurredAt: nowIso,
      },
      optimisticOrder: {
        ...order,
        checklists: optimisticChecklists,
        updatedAt: nowIso,
      },
    });
    void Haptics.selectionAsync();
  }

  async function handleAddItem() {
    if (!order || !itemDesc.trim()) return;
    const qty = Math.max(0.01, Number(itemQty.replace(",", ".")) || 1);
    const prod = selectedProductId
      ? catalog.products.find((p) => p.id === selectedProductId)
      : null;
    const unitPrice = prod?.salePrice ?? 0;
    const serials = itemSerial
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const nowIso = new Date().toISOString();

    await enqueueAndOptimisticallyUpdate({
      mutation: {
        clientMutationId: generateClientMutationId(),
        type: "add_item",
        serviceOrderId: order.id,
        itemKind: "product",
        productId: prod?.id ?? null,
        description: itemDesc.trim(),
        unit: prod?.unit ?? "UN",
        quantity: qty,
        unitPrice,
        serialNumbers: serials,
        billingMode: order.defaultBillingMode,
        occurredAt: nowIso,
      },
      optimisticOrder: {
        ...order,
        updatedAt: nowIso,
        items: [
          ...order.items,
          {
            id: `local-${Date.now()}`,
            itemKind: "product",
            productId: prod?.id ?? null,
            serviceCatalogId: null,
            description: itemDesc.trim(),
            unit: prod?.unit ?? "UN",
            quantity: qty,
            unitPrice,
            totalPrice: Number((qty * unitPrice).toFixed(2)),
            serialNumbers: serials,
            billingMode: order.defaultBillingMode,
            approvalStatus: "pre_approved",
          },
        ],
      },
    });

    setItemDesc("");
    setItemQty("1");
    setItemSerial("");
    setSelectedProductId(null);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  async function handleAttachPhoto(source: "camera" | "library") {
    if (!order) return;
    try {
      const picked = await pickFieldPhoto(source);
      if (!picked) return;
      const nowIso = new Date().toISOString();

      await enqueueAndOptimisticallyUpdate({
        mutation: {
          clientMutationId: generateClientMutationId(),
          type: "register_attachment",
          serviceOrderId: order.id,
          fileKey: "",
          fileName: picked.fileName,
          mimeType: "image/jpeg",
          fileSize: picked.fileSize,
          kind: "photo_after",
          visibility: "public",
          caption: "Registro em campo",
          occurredAt: nowIso,
        },
        localFileUri: picked.uri,
        localFileMime: "image/jpeg",
        localFileName: picked.fileName,
        optimisticOrder: {
          ...order,
          updatedAt: nowIso,
          attachments: [
            ...order.attachments,
            {
              id: `local-att-${Date.now()}`,
              kind: "photo_after",
              visibility: "public",
              fileName: picked.fileName,
              mimeType: "image/jpeg",
              caption: "Registro em campo",
              url: picked.uri,
              createdAt: nowIso,
            },
          ],
        },
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Alert.alert(
        "Foto",
        err instanceof Error ? err.message : "Não foi possível anexar a foto.",
      );
    }
  }

  async function handleSaveReport(signatureDataUrl?: string) {
    if (!order) return;
    const nowIso = new Date().toISOString();
    await enqueueAndOptimisticallyUpdate({
      mutation: {
        clientMutationId: generateClientMutationId(),
        type: "save_report",
        serviceOrderId: order.id,
        technicalReport: techReport.trim() || null,
        customerSummary: customerSummary.trim() || null,
        customerSignedByName: signerName.trim() || null,
        customerSignatureDataUrl: signatureDataUrl ?? null,
        occurredAt: nowIso,
      },
      optimisticOrder: {
        ...order,
        technicalReport: techReport.trim() || order.technicalReport,
        customerSummary: customerSummary.trim() || order.customerSummary,
        customerSignedByName: signatureDataUrl
          ? signerName.trim() || "Responsável no local"
          : order.customerSignedByName,
        customerSignedAt: signatureDataUrl ? nowIso : order.customerSignedAt,
        updatedAt: nowIso,
      },
    });
    if (signatureDataUrl) setShowSignature(false);
    Alert.alert("Salvo", "Laudo salvo localmente e sincronizado com o Facila.");
  }

  async function handleToggleVoiceRecording() {
    if (!order) return;
    if (!isRecording) {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          "Microfone",
          "Permita o microfone para gravar o fechamento por voz com IA.",
        );
        return;
      }
      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsRecording(true);
      setVoiceResult(null);
      return;
    }

    setIsRecording(false);
    await audioRecorder.stop();
    const uri = audioRecorder.uri;
    if (!uri) return;

    if (!isOnline) {
      Alert.alert(
        "Sem conexão",
        "Conecte-se à internet para enviar o relato de voz ao Google Gemini.",
      );
      return;
    }

    setIsAnalyzingVoice(true);
    try {
      const formData = new FormData();
      formData.append("audio", {
        uri,
        name: "relato-campo.m4a",
        type: "audio/mp4",
      } as unknown as Blob);

      const res = await apiRequest<VoiceCloseAiResult>(
        `/api/mobile/v1/service-orders/${order.id}/ai-voice-close`,
        {
          method: "POST",
          formData,
          timeoutMs: 45_000,
        },
      );
      setVoiceResult(res);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err) {
      Alert.alert(
        "IA por Voz",
        err instanceof Error ? err.message : "Erro ao processar áudio com a IA.",
      );
    } finally {
      setIsAnalyzingVoice(false);
    }
  }

  async function handleApplyVoiceResult() {
    if (!order || !voiceResult) return;
    setTechReport(voiceResult.technicalReport);
    setCustomerSummary(voiceResult.customerSummary);

    const nowIso = new Date().toISOString();
    await enqueueAndOptimisticallyUpdate({
      mutation: {
        clientMutationId: generateClientMutationId(),
        type: "save_report",
        serviceOrderId: order.id,
        technicalReport: voiceResult.technicalReport,
        customerSummary: voiceResult.customerSummary,
        laborMinutes: voiceResult.suggestedLaborMinutes,
        occurredAt: nowIso,
      },
      optimisticOrder: {
        ...order,
        technicalReport: voiceResult.technicalReport,
        customerSummary: voiceResult.customerSummary,
        updatedAt: nowIso,
      },
    });

    for (const det of voiceResult.detectedItems) {
      await enqueueAndOptimisticallyUpdate({
        mutation: {
          clientMutationId: generateClientMutationId(),
          type: "add_item",
          serviceOrderId: order.id,
          itemKind: det.itemKind,
          productId: det.itemKind === "product" ? det.matchedCatalogId : null,
          serviceCatalogId: det.itemKind === "service" ? det.matchedCatalogId : null,
          description: det.description,
          unit: det.unit,
          quantity: det.quantity,
          unitPrice: det.unitPrice,
          serialNumbers: det.serialNumbers,
          billingMode: det.billingMode,
          occurredAt: nowIso,
        },
      });
    }

    setVoiceResult(null);
    Alert.alert("Aplicado!", "Laudo e itens sugeridos pela IA foram aplicados na OS.");
  }

  function handleOpenWhatsAppMagicLink() {
    if (!order) return;
    const phoneDigits = (order.clientPhone || "").replace(/\D/g, "");
    const phoneWithDdi =
      phoneDigits.length >= 10 && !phoneDigits.startsWith("55")
        ? `55${phoneDigits}`
        : phoneDigits;
    const message = `Olá, ${order.clientName}! Acompanhe em tempo real sua Ordem de Serviço ${order.code} (${order.title}) pelo link seguro:\n${order.publicUrl}`;
    const url = phoneWithDdi
      ? `https://wa.me/${phoneWithDdi}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    void Linking.openURL(url);
  }

  // Botão primário da Regra dos 3 Toques
  const primaryAction: {
    label: string;
    next: ServiceOrderStatus;
    gps?: boolean;
  } | null =
    order.status === "open" || order.status === "scheduled"
      ? { label: "1. Iniciar Deslocamento", next: "en_route" }
      : order.status === "en_route"
        ? { label: "2. Cheguei — Check-in GPS", next: "in_progress", gps: true }
        : order.status === "in_progress"
          ? { label: "3. Concluir Atendimento", next: "completed" }
          : order.status === "awaiting_parts" || order.status === "awaiting_approval"
            ? { label: "Retomar Execução", next: "in_progress" }
            : null;

  return (
    <Screen edges={["top"]}>
      {/* Top Bar Navy */}
      <View style={[styles.topBar, { backgroundColor: theme.navy }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft color="#FFFFFF" size={22} />
        </Pressable>
        <View style={styles.topBarCenter}>
          <Text style={[styles.codeText, { fontFamily: Fonts.mono }]}>
            {order.code}
          </Text>
          <Text numberOfLines={1} style={styles.clientSub}>
            {order.clientName}
          </Text>
        </View>
        <StatusPill status={order.status} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Resumo & Ação Principal (Regra dos 3 Toques) */}
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={[styles.title, { color: theme.text }]}>{order.title}</Text>
            <PriorityPill priority={order.priority} />
          </View>
          {order.description ? (
            <Text style={[styles.body, { color: theme.textSecondary }]}>
              {order.description}
            </Text>
          ) : null}
          {order.addressLabel ? (
            <Text style={[styles.meta, { color: theme.textSecondary }]}>
              📍 {order.addressLabel}
            </Text>
          ) : null}

          {primaryAction ? (
            <Button
              label={primaryAction.label}
              variant="navy"
              loading={busyAction}
              onPress={() => {
                void handleTransition(primaryAction.next, primaryAction.gps);
              }}
            />
          ) : null}

          <View style={styles.quickRow}>
            {order.addressLabel || order.latitude != null ? (
              <Button
                label="Rota"
                size="sm"
                variant="outline"
                icon={Navigation}
                style={styles.flex}
                onPress={() => {
                  const dest =
                    order.latitude != null && order.longitude != null
                      ? `${order.latitude},${order.longitude}`
                      : encodeURIComponent(order.addressLabel || "");
                  void Linking.openURL(
                    `https://www.google.com/maps/dir/?api=1&destination=${dest}`,
                  );
                }}
              />
            ) : null}
            <Button
              label="Link Mágico Whats"
              size="sm"
              variant="tonal"
              icon={MessageCircle}
              style={styles.flex}
              onPress={handleOpenWhatsAppMagicLink}
            />
          </View>
        </Card>

        {/* Fechamento Mágico por Voz (Gemini 2.5 Flash-Lite) */}
        {!isReadOnly ? (
          <Card
            style={[
              styles.card,
              {
                borderColor: theme.primary,
                backgroundColor: theme.primaryMuted,
              },
            ]}
          >
            <View style={styles.sectionHeader}>
              <Sparkles color={theme.navy} size={18} />
              <Text style={[styles.sectionTitle, { color: theme.navy }]}>
                Fechamento por Voz com IA (Gemini)
              </Text>
            </View>
            <Text style={[styles.meta, { color: theme.primaryText }]}>
              Fale em 30 segundos o que fez, peças e seriais — a IA escreve o laudo e preenche os itens automaticamente.
            </Text>

            <Button
              label={
                isRecording
                  ? "Parar e Processar Áudio"
                  : isAnalyzingVoice
                    ? "Analisando relato na IA..."
                    : "Gravar Relato Técnico por Voz"
              }
              variant={isRecording ? "danger" : "primary"}
              icon={isRecording ? Square : Mic}
              loading={isAnalyzingVoice}
              onPress={() => {
                void handleToggleVoiceRecording();
              }}
            />

            {voiceResult ? (
              <View style={[styles.aiPreview, { backgroundColor: theme.surface }]}>
                <Text style={[styles.aiLabel, { color: theme.navy }]}>
                  Laudo sugerido:
                </Text>
                <Text style={[styles.body, { color: theme.text }]}>
                  {voiceResult.technicalReport}
                </Text>
                <Text style={[styles.aiLabel, { color: theme.primary }]}>
                  Resumo ao cliente:
                </Text>
                <Text style={[styles.body, { color: theme.text }]}>
                  {voiceResult.customerSummary}
                </Text>
                {voiceResult.detectedItems.length > 0 ? (
                  <Text style={[styles.meta, { color: theme.textSecondary }]}>
                    Peças/Serviços identificados:{" "}
                    {voiceResult.detectedItems
                      .map((d) => `${d.description} (${d.quantity} ${d.unit})`)
                      .join(", ")}
                  </Text>
                ) : null}
                <Button
                  label="Confirmar e Aplicar na OS"
                  variant="navy"
                  size="sm"
                  icon={CheckCircle2}
                  onPress={() => {
                    void handleApplyVoiceResult();
                  }}
                />
              </View>
            ) : null}
          </Card>
        ) : null}

        {/* Checklists Interativos */}
        {order.checklists.length > 0 ? (
          <Card style={styles.card}>
            <View style={styles.sectionHeader}>
              <ClipboardCheck color={theme.primary} size={18} />
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Checklists Técnicos
              </Text>
            </View>
            {order.checklists.map((cl) => (
              <View key={cl.id} style={styles.checklistGroup}>
                <Text style={[styles.clTitle, { color: theme.navy }]}>
                  {cl.title} ({cl.completedCount}/{cl.totalCount})
                </Text>
                {cl.items.map((item) => (
                  <View
                    key={item.id}
                    style={[
                      styles.clRow,
                      { borderColor: theme.border, backgroundColor: theme.backgroundElement },
                    ]}
                  >
                    <Text style={[styles.clLabel, { color: theme.text }]}>
                      {item.label}
                    </Text>
                    <View style={styles.clBtns}>
                      {(["ok", "fail", "na"] as const).map((st) => {
                        const active = item.status === st;
                        const activeBg =
                          st === "ok"
                            ? theme.success
                            : st === "fail"
                              ? theme.danger
                              : theme.textSecondary;
                        return (
                          <Pressable
                            key={st}
                            onPress={() => {
                              void handleChecklistTap(cl.id, item.id, st);
                            }}
                            style={[
                              styles.clChip,
                              {
                                backgroundColor: active ? activeBg : theme.surface,
                                borderColor: theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.clChipText,
                                { color: active ? "#FFFFFF" : theme.textSecondary },
                              ]}
                            >
                              {st === "ok" ? "OK" : st === "fail" ? "FALHA" : "N/A"}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            ))}
          </Card>
        ) : null}

        {/* Peças & Leitor QR/Código de Barras */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Package color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Peças, Equipamentos &amp; Seriais ({order.items.length})
            </Text>
          </View>

          {order.items.map((item) => (
            <View
              key={item.id}
              style={[styles.itemRow, { borderColor: theme.border }]}
            >
              <Text style={[styles.itemTitle, { color: theme.text }]}>
                {item.description} ({item.quantity} {item.unit})
              </Text>
              {item.serialNumbers.length > 0 ? (
                <Text
                  style={[
                    styles.meta,
                    { color: theme.primary, fontFamily: Fonts.mono },
                  ]}
                >
                  S/N: {item.serialNumbers.join(", ")}
                </Text>
              ) : null}
            </View>
          ))}

          {!isReadOnly ? (
            <View style={styles.addItemBox}>
              {catalog.products.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.catalogChips}
                >
                  {catalog.products.slice(0, 12).map((p) => (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        setSelectedProductId(p.id);
                        setItemDesc(p.name);
                      }}
                      style={[
                        styles.catalogChip,
                        {
                          backgroundColor:
                            selectedProductId === p.id
                              ? theme.primary
                              : theme.backgroundElement,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "600",
                          color: selectedProductId === p.id ? "#FFFFFF" : theme.text,
                        }}
                      >
                        {p.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}

              <TextInput
                value={itemDesc}
                onChangeText={setItemDesc}
                placeholder="Nome da peça ou serviço..."
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />

              <View style={styles.quickRow}>
                <TextInput
                  value={itemQty}
                  onChangeText={setItemQty}
                  keyboardType="decimal-pad"
                  placeholder="Qtd"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    styles.qtyInput,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
                <TextInput
                  value={itemSerial}
                  onChangeText={setItemSerial}
                  placeholder="Serial / IMEI / MAC"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    styles.flex,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
                <Button
                  label="QR"
                  size="sm"
                  variant="tonal"
                  icon={QrCode}
                  onPress={() => setScannerOpen(true)}
                />
              </View>

              <Button
                label="Adicionar Peça na OS"
                size="sm"
                variant="outline"
                disabled={!itemDesc.trim()}
                onPress={() => {
                  void handleAddItem();
                }}
              />
            </View>
          ) : null}
        </Card>

        {/* Fotos & Evidências (Compressão 1600px + Presign R2) */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <Camera color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Evidências Fotográficas ({order.attachments.length})
            </Text>
          </View>

          {order.attachments.length > 0 ? (
            <ScrollView horizontal contentContainerStyle={styles.photoRow}>
              {order.attachments.map((att) =>
                att.url ? (
                  <Image
                    key={att.id}
                    source={{ uri: att.url }}
                    style={styles.thumb}
                  />
                ) : null,
              )}
            </ScrollView>
          ) : null}

          {!isReadOnly ? (
            <View style={styles.quickRow}>
              <Button
                label="Tirar Foto"
                size="sm"
                variant="primary"
                icon={Camera}
                style={styles.flex}
                onPress={() => {
                  void handleAttachPhoto("camera");
                }}
              />
              <Button
                label="Galeria"
                size="sm"
                variant="outline"
                icon={ImageIcon}
                style={styles.flex}
                onPress={() => {
                  void handleAttachPhoto("library");
                }}
              />
            </View>
          ) : null}
        </Card>

        {/* Laudo Técnico & Assinatura no Dedo */}
        <Card style={styles.card}>
          <View style={styles.sectionHeader}>
            <PenTool color={theme.primary} size={18} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Laudo &amp; Assinatura do Cliente
            </Text>
          </View>

          <TextInput
            value={techReport}
            onChangeText={setTechReport}
            multiline
            numberOfLines={3}
            placeholder="Laudo técnico detalhado..."
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.textarea,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          <TextInput
            value={customerSummary}
            onChangeText={setCustomerSummary}
            multiline
            numberOfLines={2}
            placeholder="Resumo cordial para o cliente (Link Mágico / PDF)..."
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.textarea,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          <TextInput
            value={signerName}
            onChangeText={setSignerName}
            placeholder="Nome de quem recebeu o atendimento"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.input,
              {
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
                color: theme.text,
              },
            ]}
          />

          {order.customerSignedAt ? (
            <Text style={[styles.signedOk, { color: theme.success }]}>
              ✓ Assinado por {order.customerSignedByName || "Responsável"}
            </Text>
          ) : showSignature ? (
            <SignaturePad
              onConfirm={(dataUrl) => {
                void handleSaveReport(dataUrl);
              }}
            />
          ) : !isReadOnly ? (
            <View style={styles.quickRow}>
              <Button
                label="Salvar Laudo"
                size="sm"
                variant="outline"
                style={styles.flex}
                onPress={() => {
                  void handleSaveReport();
                }}
              />
              <Button
                label="Coletar Assinatura"
                size="sm"
                variant="navy"
                icon={PenTool}
                style={styles.flex}
                onPress={() => setShowSignature(true)}
              />
            </View>
          ) : null}
        </Card>
      </ScrollView>

      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={(code) => {
          setItemSerial((prev) => (prev ? `${prev}, ${code}` : code));
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two + 4,
  },
  backBtn: { padding: 4 },
  topBarCenter: { flex: 1 },
  codeText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  clientSub: { color: "#B3E5FC", fontSize: 12 },
  scroll: { padding: Spacing.three, gap: Spacing.three, paddingBottom: 48 },
  card: { gap: Spacing.two + 2 },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: { fontSize: 17, fontWeight: "800", flex: 1 },
  body: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12 },
  quickRow: { flexDirection: "row", gap: Spacing.two, alignItems: "center" },
  flex: { flex: 1 },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  aiPreview: {
    borderRadius: Radius.control,
    padding: Spacing.two + 4,
    gap: 6,
  },
  aiLabel: { fontSize: 12, fontWeight: "700" },
  checklistGroup: { gap: 8 },
  clTitle: { fontSize: 13, fontWeight: "700" },
  clRow: {
    borderWidth: 1,
    borderRadius: Radius.control,
    padding: 10,
    gap: 8,
  },
  clLabel: { fontSize: 13, fontWeight: "500" },
  clBtns: { flexDirection: "row", gap: 8 },
  clChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.pill,
    paddingVertical: 6,
    alignItems: "center",
  },
  clChipText: { fontSize: 11, fontWeight: "700" },
  itemRow: {
    borderBottomWidth: 1,
    paddingBottom: 6,
    gap: 2,
  },
  itemTitle: { fontSize: 14, fontWeight: "600" },
  addItemBox: { gap: 8, marginTop: 4 },
  catalogChips: { gap: 6 },
  catalogChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  input: {
    height: 42,
    borderWidth: 1,
    borderRadius: Radius.control,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  qtyInput: { width: 64 },
  textarea: {
    minHeight: 74,
    borderWidth: 1,
    borderRadius: Radius.control,
    padding: 10,
    fontSize: 14,
    textAlignVertical: "top",
  },
  photoRow: { gap: 8 },
  thumb: {
    width: 96,
    height: 96,
    borderRadius: Radius.control,
  },
  signedOk: { fontSize: 13, fontWeight: "700" },
  notFoundWrap: {
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.four,
    gap: Spacing.three,
  },
  notFoundText: { fontSize: 15, textAlign: "center" },
});
