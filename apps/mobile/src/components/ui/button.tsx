import type { LucideIcon } from "lucide-react-native";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

type ButtonProps = Omit<PressableProps, "style"> & {
  label: string;
  icon?: LucideIcon;
  loading?: boolean;
  variant?: "primary" | "navy" | "tonal" | "outline" | "danger" | "ghost";
  size?: "md" | "sm";
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  icon: IconComp,
  loading = false,
  variant = "primary",
  size = "md",
  disabled,
  style,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const backgroundColor =
    variant === "primary"
      ? theme.primary
      : variant === "navy"
        ? theme.navy
        : variant === "danger"
          ? theme.danger
          : variant === "tonal"
            ? theme.primaryMuted
            : "transparent";

  const textColor =
    variant === "primary"
      ? theme.onPrimary
      : variant === "navy" || variant === "danger"
        ? "#FFFFFF"
        : variant === "tonal"
          ? theme.primaryText
          : theme.primary;

  const borderColor = variant === "outline" ? theme.border : "transparent";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        size === "sm" && styles.buttonSm,
        {
          backgroundColor,
          borderColor,
          borderWidth: variant === "outline" ? 1 : 0,
          opacity: isDisabled ? 0.55 : pressed ? 0.85 : 1,
        },
        style,
      ]}
      {...rest}
    >
      <View style={styles.content}>
        {loading ? <ActivityIndicator size="small" color={textColor} /> : null}
        {!loading && IconComp ? (
          <IconComp color={textColor} size={size === "sm" ? 15 : 18} />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            size === "sm" && styles.labelSm,
            { color: textColor },
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: Radius.control,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.three,
  },
  buttonSm: {
    minHeight: 36,
    paddingHorizontal: Spacing.two + 4,
  },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
    flexShrink: 1,
  },
  labelSm: {
    fontSize: 13,
  },
});
