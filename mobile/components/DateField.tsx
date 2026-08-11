import DateTimePicker, { type DateTimePickerChangeEvent } from "@react-native-community/datetimepicker";
import { useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Tap from "./Tap";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { fieldLabel: string; value: string; onChange: (formatted: string) => void; placeholder?: string; withYear?: boolean; maximumDate?: Date };

function parseDate(v: string, withYear: boolean): Date {
  const now = new Date();
  if (withYear) {
    const m = (v || "").match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return now;
    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isNaN(d.getTime()) ? now : d;
  }
  const m = (v || "").match(/(\d{1,2})\/(\d{1,2})/);
  if (!m) return now;
  const d = new Date(now.getFullYear(), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(d.getTime()) ? now : d;
}

function formatDate(d: Date, withYear: boolean): string {
  const base = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  return withYear ? `${base}/${d.getFullYear()}` : base;
}

/** Sélecteur de date natif — JJ/MM par défaut (cohérent avec le reste de l'app, cycle en cours), ou JJ/MM/AAAA (`withYear`) pour des dates indépendantes du cycle mensuel qui peuvent s'étaler sur plusieurs années. */
export default function DateField({ fieldLabel, value, onChange, placeholder, withYear = false, maximumDate }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [show, setShow] = useState(false);

  function handleValueChange(_event: DateTimePickerChangeEvent, selected: Date) {
    if (Platform.OS === "android") setShow(false);
    onChange(formatDate(selected, withYear));
  }

  function handleDismiss() {
    setShow(false);
  }

  return (
    <View>
      <Tap style={styles.box} onPress={() => setShow(true)}>
        <Text style={styles.label}>{fieldLabel}</Text>
        <Text style={[styles.value, !value && styles.placeholder]}>{value || placeholder || (withYear ? "JJ/MM/AAAA" : "JJ/MM")}</Text>
      </Tap>
      {show ? (
        <View style={Platform.OS === "ios" ? styles.iosPicker : undefined}>
          <DateTimePicker value={parseDate(value, withYear)} mode="date" display="default" maximumDate={maximumDate} onValueChange={handleValueChange} onDismiss={handleDismiss} />
          {Platform.OS === "ios" ? (
            <Tap style={styles.doneBtn} onPress={() => setShow(false)}>
              <Text style={styles.doneText}>Terminé</Text>
            </Tap>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    box: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 8, marginBottom: 12 },
    label: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
    value: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.ink, paddingVertical: 2 },
    placeholder: { color: colors.muted2, fontFamily: fonts.sans },
    iosPicker: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, marginBottom: 12, overflow: "hidden" },
    doneBtn: { alignItems: "center", padding: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.lineSoft },
    doneText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.orange },
  });
}
