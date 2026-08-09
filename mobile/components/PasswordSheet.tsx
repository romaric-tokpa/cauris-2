import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { visible: boolean; onClose: () => void; onUnauthorized: () => void };

const PIN_LENGTH = 6;

export default function PasswordSheet({ visible, onClose, onUnauthorized }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [oldPin, setOldPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setOldPin("");
      setNewPin("");
      setConfirm("");
      setDone(false);
      setError(null);
    }
  }, [visible]);

  const mismatch = confirm.length > 0 && newPin !== confirm;
  const canSave = oldPin.length === PIN_LENGTH && newPin.length === PIN_LENGTH && newPin === confirm;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch("/api/auth/password", { method: "POST", body: JSON.stringify({ oldPassword: oldPin, newPassword: newPin }) });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b.error === "invalid_password" ? "Code PIN actuel incorrect." : "Échec de la mise à jour.");
        return;
      }
      setDone(true);
    } catch (e) {
      if (e instanceof UnauthorizedError) return onUnauthorized();
      setError("Échec de la mise à jour.");
    } finally {
      setSaving(false);
    }
  }

  if (done) {
    return (
      <Sheet visible={visible} onClose={onClose} title="Code PIN">
        <View style={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <Feather name="check" size={26} color={colors.green} />
          </View>
          <Text style={styles.doneTitle}>Code PIN modifié</Text>
          <Text style={styles.doneSub}>Ton nouveau code PIN est actif. Utilise-le à ta prochaine connexion.</Text>
          <Tap style={styles.saveBtn} onPress={onClose}>
            <Text style={styles.saveText}>Terminé</Text>
          </Tap>
        </View>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Code PIN">
      <Text style={styles.label}>Code PIN actuel</Text>
      <View style={styles.fieldBox}>
        <TextInput
          style={styles.fieldPin}
          value={oldPin}
          onChangeText={(v) => setOldPin(v.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          placeholder="6 chiffres"
          placeholderTextColor={colors.muted2}
        />
      </View>

      <Text style={styles.label}>Nouveau code PIN</Text>
      <View style={styles.fieldBox}>
        <TextInput
          style={styles.fieldPin}
          value={newPin}
          onChangeText={(v) => setNewPin(v.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          placeholder="6 chiffres"
          placeholderTextColor={colors.muted2}
        />
      </View>

      <Text style={styles.label}>Confirmer le nouveau code</Text>
      <View style={styles.fieldBox}>
        <TextInput
          style={styles.fieldPin}
          value={confirm}
          onChangeText={(v) => setConfirm(v.replace(/\D/g, "").slice(0, PIN_LENGTH))}
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          secureTextEntry
          placeholder="6 chiffres"
          placeholderTextColor={colors.muted2}
        />
      </View>

      {mismatch ? <Text style={styles.error}>Les codes ne correspondent pas</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Tap style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]} onPress={handleSave} disabled={!canSave || saving}>
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Mettre à jour</Text>}
      </Tap>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.muted, marginHorizontal: 2, marginBottom: 8 },
    fieldBox: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
    fieldPin: { fontFamily: fonts.monoBold, fontSize: 20, color: colors.ink, textAlign: "center", letterSpacing: 8 },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 12.5 },
    saveBtn: { alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.anthracite, marginTop: 8 },
    saveBtnDisabled: { backgroundColor: colors.segmentOff },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
    doneWrap: { alignItems: "center", gap: 12, paddingVertical: 26, paddingHorizontal: 10 },
    doneIcon: { width: 64, height: 64, borderRadius: 999, backgroundColor: colors.greenBg, alignItems: "center", justifyContent: "center" },
    doneTitle: { fontFamily: fonts.sansBold, fontSize: 19, color: colors.ink },
    doneSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2, textAlign: "center", maxWidth: 260 },
  });
}
