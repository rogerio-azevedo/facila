import { CameraView, useCameraPermissions } from "expo-camera";
import { X } from "lucide-react-native";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Button } from "./button";

type BarcodeScannerModalProps = {
  visible: boolean;
  onClose: () => void;
  onScanned: (value: string) => void;
};

export function BarcodeScannerModal({
  visible,
  onClose,
  onScanned,
}: BarcodeScannerModalProps) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: "#000000" }]}>
        <View style={styles.topBar}>
          <Text style={styles.title}>Ler QR Code / Serial do Equipamento</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <X color="#FFFFFF" size={22} />
          </Pressable>
        </View>

        {!permission?.granted ? (
          <View style={styles.center}>
            <Text style={styles.permText}>
              Precisamos da câmera para ler códigos de barras e QR Codes de seriais.
            </Text>
            <Button
              label="Permitir Câmera"
              onPress={() => {
                void requestPermission();
              }}
            />
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{
                barcodeTypes: [
                  "qr",
                  "code128",
                  "code39",
                  "ean13",
                  "ean8",
                  "datamatrix",
                ],
              }}
              onBarcodeScanned={
                locked
                  ? undefined
                  : (result) => {
                      if (!result.data) return;
                      setLocked(true);
                      onScanned(result.data.trim());
                      setTimeout(() => setLocked(false), 1200);
                      onClose();
                    }
              }
            />
            <View style={[styles.reticle, { borderColor: theme.sky }]} />
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 56,
    paddingBottom: Spacing.three,
    paddingHorizontal: Spacing.three,
    backgroundColor: "#003366",
  },
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
  closeBtn: { padding: 6 },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.four,
    gap: Spacing.three,
  },
  permText: { color: "#FFFFFF", textAlign: "center", fontSize: 15 },
  cameraWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  reticle: {
    width: 240,
    height: 240,
    borderRadius: Radius.card,
    borderWidth: 3,
    backgroundColor: "transparent",
  },
});
