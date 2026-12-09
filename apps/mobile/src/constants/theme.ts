import { Platform } from "react-native";

export const Colors = {
  light: {
    navy: "#003366",
    navyDeep: "#002244",
    primary: "#1976D2",
    primaryMuted: "#E3F2FD",
    primaryText: "#0D47A1",
    onPrimary: "#FFFFFF",
    sky: "#B3E5FC",
    background: "#F4F7FA",
    surface: "#FFFFFF",
    backgroundElement: "#EDF2F7",
    border: "#DCE4EE",
    text: "#1D2732",
    textSecondary: "#5A6B7C",
    success: "#16A34A",
    successSoft: "#DCFCE7",
    warning: "#D97706",
    warningSoft: "#FEF3C7",
    danger: "#DC2626",
    dangerSoft: "#FEE2E2",
  },
  dark: {
    navy: "#003366",
    navyDeep: "#001B36",
    primary: "#42A5F5",
    primaryMuted: "#102A43",
    primaryText: "#90CAF9",
    onPrimary: "#061626",
    sky: "#B3E5FC",
    background: "#0D131A",
    surface: "#151E28",
    backgroundElement: "#1D2836",
    border: "#263547",
    text: "#F1F5F9",
    textSecondary: "#94A3B8",
    success: "#4ADE80",
    successSoft: "#143524",
    warning: "#FBBF24",
    warningSoft: "#3A2B0E",
    danger: "#F87171",
    dangerSoft: "#3F171A",
  },
} as const;

export type ThemeColors = (typeof Colors)["light"] | (typeof Colors)["dark"];

export const Fonts = {
  mono: Platform.select({
    ios: "ui-monospace",
    default: "monospace",
  }),
} as const;

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
} as const;

export const Radius = {
  control: 10,
  card: 14,
  sheet: 20,
  pill: 999,
} as const;

export const Shadow = {
  card: {
    shadowColor: "#003366",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
} as const;
