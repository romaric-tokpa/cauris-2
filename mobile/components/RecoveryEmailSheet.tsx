import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { fetchRecoveryEmail, saveRecoveryEmail } from "../lib/pinRecovery";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { visible: boolean; onClose: () => void; onSaved: (email: string) => void };

export default function RecoveryEmailSheet({ visible, onClose, onSaved }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setLoading(true);
    fetchRecoveryEmail()
      .then((e) => setEmail(e ?? ""))
      .finally(() => setLoading(false));
  }, [visible]);

  const canSave = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const trimmed = email.trim();
    const result = await saveRecoveryEmail(trimmed);
    setSaving(false);
    if (!result.ok) {
      setError("Adresse invalide.");
      return;
    }
    onSaved(trimmed);
    onClose();
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="E-mail de récupération">
      <Text style={styles.intro}>Utilisé uniquement pour t&apos;envoyer un code si tu oublies ton code PIN.</Text>
      {loading ? (
        <ActivityIndicator color={colors.anthracite} style={{ marginVertical: 20 }} />
      ) : (
        <>
          <View style={styles.fieldBox}>
            <TextInput
              style={styles.field}
              value={email}
              onChangeText={setEmail}
              placeholder="toi@exemple.com"
              placeholderTextColor={colors.muted2}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Tap style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]} onPress={handleSave} disabled={!canSave || saving}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Enregistrer</Text>}
          </Tap>
        </>
      )}
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    intro: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted, marginBottom: 16, lineHeight: 18 },
    fieldBox: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
    field: { fontFamily: fonts.sans, fontSize: 15, color: colors.ink },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 12.5 },
    saveBtn: { alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.anthracite },
    saveBtnDisabled: { backgroundColor: colors.segmentOff },
    saveText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
  });
}
