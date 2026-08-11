import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { fmt } from "../lib/format";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type PilotMonth = { label: string; isActive: boolean; revenu: number; depense: number; net: number };
type PilotResponse = { months: PilotMonth[] };

type Props = {
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onUnauthorized: () => void;
};

/** Formulaire de clôture du cycle actif — récapitule revenus/dépenses/net du mois avant de reporter les soldes sur le mois suivant. */
export default function ClotureSheet({ visible, onClose, onClosed, onUnauthorized }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [active, setActive] = useState<PilotMonth | null>(null);
  const [loading, setLoading] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLoading(true);
    setActive(null);
    apiFetch("/api/pilot")
      .then((r) => r.json())
      .then((data: PilotResponse) => setActive(data.months.find((m) => m.isActive) ?? null))
      .catch((e) => {
        if (e instanceof UnauthorizedError) onUnauthorized();
      })
      .finally(() => setLoading(false));
  }, [visible, onUnauthorized]);

  function confirmClose() {
    Alert.alert(
      "Clôturer le cycle",
      "Les soldes de comptes et coffres sont reportés comme point de départ du mois suivant. Le mois actuel reste consultable dans l'historique.",
      [
        { text: "Annuler", style: "cancel" },
        { text: "Clôturer", onPress: doClose },
      ],
    );
  }

  async function doClose() {
    setClosing(true);
    try {
      const res = await apiFetch("/api/pilot/close", { method: "POST" });
      if (res.ok) onClosed();
    } catch (e) {
      if (e instanceof UnauthorizedError) onUnauthorized();
    } finally {
      setClosing(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Clôture du cycle">
      {loading || !active ? (
        <ActivityIndicator color={colors.anthracite} style={{ marginVertical: 30 }} />
      ) : (
        <>
          <Text style={styles.label}>{active.label}</Text>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Revenus</Text>
              <Text style={[styles.statVal, { color: colors.green }]}>{fmt(active.revenu)}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Dépenses</Text>
              <Text style={[styles.statVal, { color: colors.red }]}>{fmt(active.depense)}</Text>
            </View>
            <View style={styles.stat}>
              <Text style={styles.statLabel}>Net</Text>
              <Text style={styles.statVal}>{fmt(active.net)}</Text>
            </View>
          </View>
          <Text style={styles.hint}>
            Les soldes de comptes et coffres seront reportés comme point de départ du mois suivant. Le mois actuel restera consultable dans l&apos;historique.
          </Text>
          <Tap style={styles.closeBtn} onPress={confirmClose} disabled={closing}>
            {closing ? <ActivityIndicator color="#fff" /> : <Text style={styles.closeBtnText}>Clôturer le cycle</Text>}
          </Tap>
        </>
      )}
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    label: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.ink, marginBottom: 16 },
    statsRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
    stat: { flex: 1, backgroundColor: colors.fillSoft, borderRadius: 14, padding: 12 },
    statLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
    statVal: { fontFamily: fonts.monoBold, fontSize: 14, color: colors.ink, marginTop: 2 },
    hint: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.muted2, marginBottom: 18, lineHeight: 18 },
    closeBtn: { alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
    closeBtnText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
