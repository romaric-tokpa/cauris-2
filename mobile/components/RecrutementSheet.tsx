import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import Chip from "./Chip";
import DateField from "./DateField";
import { AmountField, ChipScroller, TextField } from "./FormField";
import SelectField from "./SelectField";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { fmt } from "../lib/format";
import { estimateBrutFromNet } from "../lib/payrollCi";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

export type EditableRecrutement = {
  id: string;
  client: string;
  poste: string;
  salaireBrut: number;
  tauxFacturation: number;
  partPct: number;
  dateSucces: string;
};

function todayFR(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
  editing?: EditableRecrutement | null;
};

const TAUX_OPTIONS = ["1x", "1,5x"];
function tauxToLabel(t: number): string {
  return t === 1.5 ? "1,5x" : "1x";
}
function labelToTaux(l: string): number {
  return l === "1,5x" ? 1.5 : 1;
}

/** Mirroir du taux serveur (src/lib/recrutements.ts) — uniquement pour l'aperçu affiché avant enregistrement. */
const TAUX_COMMISSION = 7.5;
const PART_PRESETS = ["100", "80", "20"];

/** Création/édition d'un besoin de recrutement — client, poste, salaire brut, taux de facturation (commission fixée à 7,5%). */
export default function RecrutementSheet({ visible, onClose, onSaved, onUnauthorized, editing }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [client, setClient] = useState("");
  const [poste, setPoste] = useState("");
  const [salaireType, setSalaireType] = useState<"brut" | "net">("brut");
  const [salaireBrut, setSalaireBrut] = useState("");
  const [tauxLabel, setTauxLabel] = useState("1x");
  const [partPct, setPartPct] = useState("100");
  const [dateSucces, setDateSucces] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setClient(editing?.client ?? "");
      setPoste(editing?.poste ?? "");
      setSalaireType("brut");
      setSalaireBrut(editing ? String(editing.salaireBrut) : "");
      setTauxLabel(tauxToLabel(editing?.tauxFacturation ?? 1));
      setPartPct(editing ? String(editing.partPct) : "100");
      setDateSucces(editing?.dateSucces ?? todayFR());
      setError(null);
    }
  }, [visible, editing]);

  const brutEstime = salaireType === "net" && Number(salaireBrut) > 0 ? estimateBrutFromNet(Number(salaireBrut)) : null;
  const salaireBrutNum = salaireType === "net" ? brutEstime : Number(salaireBrut) || null;
  const commissionPreview =
    salaireBrutNum && Number(partPct) > 0
      ? {
          totale: Math.round(salaireBrutNum * labelToTaux(tauxLabel) * (TAUX_COMMISSION / 100)),
          part: Math.round(salaireBrutNum * labelToTaux(tauxLabel) * (TAUX_COMMISSION / 100) * (Number(partPct) / 100)),
        }
      : null;

  async function handleSave() {
    if (!client.trim()) return setError("Renseigne le nom du client.");
    if (!poste.trim()) return setError("Renseigne le poste recherché.");
    if (!salaireBrut || Number(salaireBrut) <= 0) return setError(`Renseigne le salaire ${salaireType} du poste.`);
    if (!partPct || Number(partPct) <= 0 || Number(partPct) > 100) return setError("Renseigne ta part sur la commission (1 à 100%).");
    if (!dateSucces) return setError("Renseigne la date du recrutement.");
    setSaving(true);
    setError(null);
    try {
      const salaireBrutFinal = salaireType === "net" ? estimateBrutFromNet(Number(salaireBrut)) : Number(salaireBrut);
      const body = {
        client: client.trim(),
        poste: poste.trim(),
        salaireBrut: salaireBrutFinal,
        tauxFacturation: labelToTaux(tauxLabel),
        partPct: Number(partPct),
        dateSucces,
      };
      const res = editing
        ? await apiFetch(`/api/recrutements/${encodeURIComponent(editing.id)}`, { method: "PATCH", body: JSON.stringify(body) })
        : await apiFetch("/api/recrutements", { method: "POST", body: JSON.stringify(body) });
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
    Alert.alert("Supprimer ce recrutement", `« ${editing.client} — ${editing.poste} » sera définitivement supprimé.`, [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: handleDelete },
    ]);
  }

  async function handleDelete() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/recrutements/${encodeURIComponent(editing.id)}`, { method: "DELETE" });
      if (!res.ok) {
        setError("Échec de la suppression.");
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
    <Sheet visible={visible} onClose={onClose} title={editing ? "Modifier le recrutement" : "Nouveau recrutement"}>
      <TextField fieldLabel="Client" value={client} onChangeText={setClient} placeholder="Ex. Acme SARL" />
      <TextField fieldLabel="Poste recherché" value={poste} onChangeText={setPoste} placeholder="Ex. Comptable senior" />
      <ChipScroller>
        <Chip label="Salaire brut" active={salaireType === "brut"} onPress={() => setSalaireType("brut")} accent={colors.orange} />
        <Chip label="Salaire net" active={salaireType === "net"} onPress={() => setSalaireType("net")} accent={colors.orange} />
      </ChipScroller>
      <AmountField fieldLabel={salaireType === "net" ? "Salaire net du poste" : "Salaire brut du poste"} value={salaireBrut} onChangeText={setSalaireBrut} />
      {brutEstime != null ? (
        <Text style={styles.hint}>≈ {fmt(brutEstime)} F brut estimé (CNPS 6,3% + ITS, législation ivoirienne — hors réduction pour charges de famille).</Text>
      ) : null}
      <SelectField fieldLabel="Taux de facturation" value={tauxLabel} options={TAUX_OPTIONS} onSelect={setTauxLabel} />
      <Text style={styles.hint}>Commission totale fixée à 7,5% du montant facturé (salaire brut × taux).</Text>
      <ChipScroller>
        {PART_PRESETS.map((p) => (
          <Chip key={p} label={`${p}%`} active={partPct === p} onPress={() => setPartPct(p)} accent={colors.orange} />
        ))}
      </ChipScroller>
      <AmountField fieldLabel="Ta part sur la commission" value={partPct} onChangeText={setPartPct} unit="%" placeholder="100" />
      {commissionPreview ? (
        <Text style={styles.hint}>
          Commission totale ≈ {fmt(commissionPreview.totale)} F · ta part ({partPct}%) ≈ {fmt(commissionPreview.part)} F
        </Text>
      ) : null}
      <DateField fieldLabel="Date du recrutement" value={dateSucces} onChange={setDateSucces} withYear maximumDate={new Date()} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        {editing ? (
          <Tap style={styles.deleteBtn} onPress={confirmDelete} disabled={saving}>
            <Feather name="trash-2" size={18} color={colors.red} />
          </Tap>
        ) : null}
        <Tap style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editing ? "Enregistrer" : "Créer le recrutement"}</Text>}
        </Tap>
      </View>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    hint: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2, marginTop: -6, marginBottom: 14 },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 13 },
    actions: { flexDirection: "row", gap: 10 },
    deleteBtn: { width: 58, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.redBg },
    saveBtn: { flex: 1, alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
