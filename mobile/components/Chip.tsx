import { Feather } from "@expo/vector-icons";
import { useMemo } from "react";
import { StyleSheet, Text } from "react-native";
import Tap from "./Tap";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { label: string; active?: boolean; onPress?: () => void; accent?: string; icon?: keyof typeof Feather.glyphMap };

export default function Chip({ label, active, onPress, accent, icon }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const activeAccent = accent ?? colors.anthracite;

  return (
    <Tap style={[styles.chip, active && { backgroundColor: activeAccent, borderColor: activeAccent }]} onPress={onPress}>
      {icon ? <Feather name={icon} size={13} color={active ? "#fff" : colors.muted} /> : null}
      <Text style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
        {label}
      </Text>
    </Tap>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    chip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.line,
      marginRight: 8,
    },
    label: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.ink },
    labelActive: { color: "#fff" },
  });
}
