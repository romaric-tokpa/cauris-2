import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { AmountField } from "./FormField";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { currencySymbol } from "../lib/currency";
import { fmt } from "../lib/format";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

export type PaiementTarget = { id: string; client: string; poste: string; commission: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
  target: PaiementTarget | null;
};

/** Marque une commission payée — montant reçu pré-rempli avec la commission estimée (7,5% × ta part), à valider ou corriger si le montant réel diffère. */
export default function PaiementSheet({ visible, onClose, onSaved, onUnauthorized, target }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [montant, setMontant] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible && target) {
      setMontant(String(target.commission));
      setError(null);
    }
  }, [visible, target]);

  const montantNum = Number(montant) || 0;
  const ecart = target && montant ? montantNum - target.commission : null;

  async function handleSave() {
    if (!target) return;
    if (!montant || Number(montant) < 0) return setError("Renseigne le montant reçu.");
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/recrutements/${encodeURIComponent(target.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ statutPaiement: "payee", montantRecu: Number(montant) }),
      });
      if (!res.ok) {
        setError("Échec de l'enregistrement.");
        return;
      }
      onSaved();
    } catch (e) {
      if (e instanceof UnauthorizedError) return onUnauthorized();
      setError("Échec de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Valider le paiement">
      {target ? (
        <Text style={styles.subtitle}>
          {target.client} — {target.poste}
        </Text>
      ) : null}
      <View style={styles.estimateBox}>
        <Text style={styles.estimateLabel}>Montant estimé</Text>
        <Text style={styles.estimateValue}>
          {target ? fmt(target.commission) : "—"} {currencySymbol()}
        </Text>
      </View>
      <AmountField fieldLabel="Montant exact reçu" value={montant} onChangeText={setMontant} />
      {ecart != null ? (
        <Text style={[styles.ecart, ecart === 0 ? styles.ecartNeutral : ecart > 0 ? styles.ecartPos : styles.ecartNeg]}>
          {ecart === 0 ? "Conforme à l'estimation" : `${ecart > 0 ? "+" : "−"}${fmt(Math.abs(ecart))} ${currencySymbol()} par rapport à l'estimation`}
        </Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Tap style={styles.saveBtn} onPress={handleSave} disabled={saving}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Valider le paiement</Text>}
      </Tap>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted, marginBottom: 14, marginTop: -6 },
    estimateBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.fillSoft,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 12,
    },
    estimateLabel: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2 },
    estimateValue: { fontFamily: fonts.monoBold, fontSize: 15, color: colors.ink },
    ecart: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, marginTop: -6, marginBottom: 14 },
    ecartNeutral: { color: colors.muted2 },
    ecartPos: { color: colors.green },
    ecartNeg: { color: colors.red },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 13 },
    saveBtn: { alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.green },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
