import { useMemo, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { Button } from "./button";

type SignaturePadProps = {
  onConfirm: (svgDataUrl: string) => void;
};

function encodeBase64Ascii(str: string): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  let output = "";
  let i = 0;
  while (i < str.length) {
    const c1 = str.charCodeAt(i++);
    const c2 = i < str.length ? str.charCodeAt(i++) : Number.NaN;
    const c3 = i < str.length ? str.charCodeAt(i++) : Number.NaN;
    const e1 = c1 >> 2;
    const e2 = ((c1 & 3) << 4) | (Number.isNaN(c2) ? 0 : c2 >> 4);
    const e3 = Number.isNaN(c2) ? 64 : ((c2 & 15) << 2) | (Number.isNaN(c3) ? 0 : c3 >> 6);
    const e4 = Number.isNaN(c3) ? 64 : c3 & 63;
    output +=
      chars.charAt(e1) + chars.charAt(e2) + chars.charAt(e3) + chars.charAt(e4);
  }
  return output;
}

export function SignaturePad({ onConfirm }: SignaturePadProps) {
  const theme = useTheme();
  const [paths, setPaths] = useState<string[]>([]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setPaths((prev) => [
            ...prev,
            `M ${locationX.toFixed(1)} ${locationY.toFixed(1)}`,
          ]);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          setPaths((prev) => {
            if (prev.length === 0) return prev;
            const next = [...prev];
            next[next.length - 1] = `${next[next.length - 1]} L ${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
            return next;
          });
        },
      }),
    [],
  );

  function handleClear() {
    setPaths([]);
  }

  function handleSave() {
    if (paths.length === 0) return;
    const pathTags = paths
      .map(
        (d) =>
          `<path d="${d}" stroke="#003366" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" />`,
      )
      .join("");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="340" height="170" viewBox="0 0 340 170"><rect width="100%" height="100%" fill="#FFFFFF"/>${pathTags}</svg>`;
    const dataUrl = `data:image/svg+xml;base64,${encodeBase64Ascii(svg)}`;
    onConfirm(dataUrl);
  }

  return (
    <View style={styles.container}>
      <View
        {...panResponder.panHandlers}
        style={[
          styles.canvas,
          { borderColor: theme.border, backgroundColor: "#FFFFFF" },
        ]}
      >
        <Svg width="100%" height={170} viewBox="0 0 340 170">
          {paths.map((d, idx) => (
            <Path
              key={idx}
              d={d}
              stroke="#003366"
              strokeWidth={2.5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
        </Svg>
        {paths.length === 0 ? (
          <Text style={styles.hint}>Assine com o dedo nesta área</Text>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Button
          label="Limpar"
          variant="outline"
          size="sm"
          onPress={handleClear}
          style={styles.flex}
        />
        <Button
          label="Confirmar Assinatura"
          variant="navy"
          size="sm"
          disabled={paths.length === 0}
          onPress={handleSave}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.two },
  canvas: {
    height: 170,
    borderRadius: Radius.control,
    borderWidth: 1.5,
    borderStyle: "dashed",
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center",
  },
  hint: {
    position: "absolute",
    fontSize: 13,
    color: "#94A3B8",
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  flex: { flex: 1 },
});
