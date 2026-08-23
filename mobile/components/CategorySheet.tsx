import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { TextField } from "./FormField";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { CATEGORY_COLOR_OPTIONS, CATEGORY_ICONS, categoryColorTokens, type CategoryColor, type CategoryType } from "../lib/categories";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

export type EditableCategory = { label: string; icon: string; color: CategoryColor };

type Props = {
  visible: boolean;
  onClose: () => void;
  onSaved: () => void;
  onUnauthorized: () => void;
  /** Type de la catégorie créée/éditée — fixe pour toute la durée de vie de la feuille. */
  type: CategoryType;
  /** Présent = édition d'une catégorie existante (par défaut ou personnalisée) ; absent = création. */
  editing?: EditableCategory | null;
};

/** Création/édition d'une catégorie — nom (création uniquement, jamais renommée ensuite), icône et couleur. */
export default function CategorySheet({ visible, onClose, onSaved, onUnauthorized, type, editing }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [label, setLabel] = useState("");
  const [icon, setIcon] = useState<string>(CATEGORY_ICONS[0]);
  const [color, setColor] = useState<CategoryColor>("orange");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setLabel(editing?.label ?? "");
      setIcon(editing?.icon ?? CATEGORY_ICONS[0]);
      setColor(editing?.color ?? "orange");
      setError(null);
    }
  }, [visible, editing]);

  async function handleSave() {
    if (!editing && !label.trim()) return setError("Renseigne le nom de la catégorie.");
    setSaving(true);
    setError(null);
    try {
      const res = editing
        ? await apiFetch(`/api/categories/${encodeURIComponent(editing.label)}`, { method: "PATCH", body: JSON.stringify({ type, icon, color }) })
        : await apiFetch("/api/categories", { method: "POST", body: JSON.stringify({ type, label: label.trim(), icon, color }) });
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

  async function handleDelete() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/categories/${encodeURIComponent(editing.label)}?type=${type}`, { method: "DELETE" });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.error || "Cette catégorie par défaut ne peut pas être supprimée.");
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

  const tokens = categoryColorTokens(colors, color);

  return (
    <Sheet visible={visible} onClose={onClose} title={editing ? "Modifier la catégorie" : "Nouvelle catégorie"}>
      {!editing ? <TextField fieldLabel="Nom" value={label} onChangeText={setLabel} placeholder="Ex. Abonnements" /> : null}

      <View style={styles.previewRow}>
        <View style={[styles.previewIcon, { backgroundColor: tokens.bg }]}>
          <Feather name={icon as keyof typeof Feather.glyphMap} size={20} color={tokens.c} />
        </View>
        <Text style={styles.previewLabel} numberOfLines={1}>
          {editing?.label || label || "Aperçu"}
        </Text>
      </View>

      <Text style={styles.label}>Icône</Text>
      <View style={styles.iconGrid}>
        {CATEGORY_ICONS.map((ic) => {
          const active = icon === ic;
          return (
            <Tap key={ic} style={[styles.iconOption, active && { borderColor: tokens.c, backgroundColor: tokens.bg }]} onPress={() => setIcon(ic)}>
              <Feather name={ic as keyof typeof Feather.glyphMap} size={18} color={active ? tokens.c : colors.muted2} />
            </Tap>
          );
        })}
      </View>

      <Text style={styles.label}>Couleur</Text>
      <View style={styles.colorRow}>
        {CATEGORY_COLOR_OPTIONS.map((c) => {
          const t = categoryColorTokens(colors, c);
          const active = color === c;
          return (
            <Tap key={c} style={[styles.colorSwatch, { backgroundColor: t.c }, active && styles.colorSwatchActive]} onPress={() => setColor(c)}>
              {active ? <Feather name="check" size={16} color="#fff" /> : null}
            </Tap>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        {editing ? (
          <Tap style={styles.deleteBtn} onPress={handleDelete} disabled={saving}>
            <Feather name="trash-2" size={18} color={colors.red} />
          </Tap>
        ) : null}
        <Tap style={styles.saveBtn} onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{editing ? "Enregistrer" : "Créer la catégorie"}</Text>}
        </Tap>
      </View>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    previewRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
    previewIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
    previewLabel: { fontFamily: fonts.sansSemiBold, fontSize: 16, color: colors.ink, flexShrink: 1 },
    label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.muted, marginHorizontal: 2, marginBottom: 8 },
    iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
    iconOption: {
      width: 42,
      height: 42,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.lineSoft,
    },
    colorRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
    colorSwatch: { width: 34, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
    colorSwatchActive: { borderColor: colors.ink },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 13 },
    actions: { flexDirection: "row", gap: 10 },
    deleteBtn: { width: 58, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.redBg },
    saveBtn: { flex: 1, alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
