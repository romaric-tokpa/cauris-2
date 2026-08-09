import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { AmountField, TextField } from "./FormField";
import Sheet from "./Sheet";
import SwitchToggle from "./Switch";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

export type EditableCoffre = { id: string; nom: string; objectif: number };

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
  editing?: EditableCoffre | null;
};

export default function CoffreSheet({ visible, onClose, onSaved, onUnauthorized, editing }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [nom, setNom] = useState("");
  const [objectif, setObjectif] = useState("");
  const [bloque, setBloque] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setNom(editing?.nom ?? "");
      setObjectif(editing ? String(editing.objectif) : "");
      setBloque(false);
      setError(null);
    }
  }, [visible, editing]);

  async function handleSave() {
    if (!nom.trim()) return setError("Renseigne le nom du coffre.");
    if (!objectif || Number(objectif) <= 0) return setError("Renseigne un objectif.");
    setSaving(true);
    setError(null);
    try {
      const res = editing
        ? await apiFetch(`/api/coffres/${encodeURIComponent(editing.id)}`, {
            method: "PATCH",
            body: JSON.stringify({ objectif: Number(objectif), displayName: nom.trim() }),
          })
        : await apiFetch("/api/coffres", { method: "POST", body: JSON.stringify({ nom: nom.trim(), objectif: Number(objectif), bloque }) });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.error || "Échec de l'enregistrement.");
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

  function confirmDelete() {
    if (!editing) return;
    Alert.alert("Supprimer ce coffre", `« ${editing.nom} » sera définitivement supprimé.`, [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: handleDelete },
    ]);
  }

  async function handleDelete() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/coffres/${encodeURIComponent(editing.id)}`, { method: "DELETE" });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.error === "non_vide" ? "Vide le coffre avant de le supprimer." : "Échec de la suppression.");
        return;
      }
      onSaved();
    } catch (e) {
      if (e instanceof UnauthorizedError) return onUnauthorized();
      setError("Échec de la suppression.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={editing ? "Modifier le coffre" : "Nouveau coffre"}>
      <TextField fieldLabel="Nom du coffre" value={nom} onChangeText={setNom} placeholder="Ex. Coffre voyage" />
      <AmountField fieldLabel="Objectif" value={objectif} onChangeText={setObjectif} />
      {!editing ? (
        <View style={styles.bloqueRow}>
          <View>
            <Text style={styles.bloqueTitle}>Épargne bloquée</Text>
            <Text style={styles.bloqueSub}>Non disponible au quotidien</Text>
          </View>
          <SwitchToggle value={bloque} onValueChange={setBloque} />
        </View>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        {editing ? (
          <Tap style={styles.deleteBtn} onPress={confirmDelete} disabled={saving}>
            <Feather name="trash-2" size={18} color={colors.red} />
          </Tap>
        ) : null}
        <Tap style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editing ? "Enregistrer" : "Créer le coffre"}</Text>}
        </Tap>
      </View>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    bloqueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.lineSoft,
      borderRadius: 14,
      padding: 14,
      marginBottom: 16,
    },
    bloqueTitle: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
    bloqueSub: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2, marginTop: 2 },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 13 },
    actions: { flexDirection: "row", gap: 10 },
    deleteBtn: { width: 58, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.redBg },
    saveBtn: { flex: 1, alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
