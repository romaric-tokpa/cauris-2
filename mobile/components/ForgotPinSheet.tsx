import { Feather } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import Sheet from "./Sheet";
import Tap from "./Tap";
import { apiFetch } from "../lib/api";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { visible: boolean; onClose: () => void };
type Step = "request" | "confirm" | "done";

const PIN_LENGTH = 6;

export default function ForgotPinSheet({ visible, onClose }: Props) {
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [step, setStep] = useState<Step>("request");
  const [code, setCode] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setStep("request");
    setCode("");
    setNewPin("");
    setConfirmPin("");
    setError(null);
  }, [visible]);

  async function handleRequest() {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/auth/forgot", { method: "POST" });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(
          b.error === "no_recovery_email"
            ? "Aucun e-mail de récupération configuré — connecte-toi une fois pour en ajouter un dans Réglages."
            : "Envoi impossible. Réessaie dans un instant.",
        );
        return;
      }
      setStep("confirm");
    } catch {
      setError("Envoi impossible. Réessaie dans un instant.");
    } finally {
      setBusy(false);
    }
  }

  const mismatch = confirmPin.length > 0 && newPin !== confirmPin;
  const canConfirm = code.length === PIN_LENGTH && newPin.length === PIN_LENGTH && newPin === confirmPin;

  async function handleConfirm() {
    if (!canConfirm) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/auth/reset", { method: "POST", body: JSON.stringify({ code, newPin }) });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        if (b.error === "invalid_code") setError("Code incorrect.");
        else if (b.error === "expired") setError("Le code a expiré — redemandes-en un.");
        else if (b.error === "locked") setError(String(b.message ?? "Trop de tentatives."));
        else setError("Échec de la mise à jour.");
        return;
      }
      setStep("done");
    } catch {
      setError("Échec de la mise à jour.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "done") {
    return (
      <Sheet visible={visible} onClose={onClose} title="Code PIN oublié">
        <View style={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <Feather name="check" size={26} color={colors.green} />
          </View>
          <Text style={styles.doneTitle}>Nouveau code PIN actif</Text>
          <Text style={styles.doneSub}>Utilise-le dès maintenant pour te connecter.</Text>
          <Tap style={styles.primaryBtn} onPress={onClose}>
            <Text style={styles.primaryBtnText}>Terminé</Text>
          </Tap>
        </View>
      </Sheet>
    );
  }

  if (step === "confirm") {
    return (
      <Sheet visible={visible} onClose={onClose} title="Code PIN oublié">
        <Text style={styles.intro}>Un code à 6 chiffres a été envoyé par e-mail. Il est valable 10 minutes.</Text>

        <Text style={styles.label}>Code reçu par e-mail</Text>
        <View style={styles.fieldBox}>
          <TextInput
            style={styles.fieldPin}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            keyboardType="number-pad"
            maxLength={PIN_LENGTH}
            placeholder="000000"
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
            value={confirmPin}
            onChangeText={(v) => setConfirmPin(v.replace(/\D/g, "").slice(0, PIN_LENGTH))}
            keyboardType="number-pad"
            maxLength={PIN_LENGTH}
            secureTextEntry
            placeholder="6 chiffres"
            placeholderTextColor={colors.muted2}
          />
        </View>

        {mismatch ? <Text style={styles.error}>Les codes ne correspondent pas</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Tap style={[styles.primaryBtn, !canConfirm && styles.primaryBtnDisabled]} onPress={handleConfirm} disabled={!canConfirm || busy}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Valider le nouveau code</Text>}
        </Tap>
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Code PIN oublié">
      <Text style={styles.intro}>On t&apos;envoie un code à 6 chiffres par e-mail pour définir un nouveau code PIN.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Tap style={styles.primaryBtn} onPress={handleRequest} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Envoyer le code</Text>}
      </Tap>
    </Sheet>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    intro: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.muted, marginBottom: 18, lineHeight: 19 },
    label: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.muted, marginHorizontal: 2, marginBottom: 8 },
    fieldBox: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14 },
    fieldPin: { fontFamily: fonts.monoBold, fontSize: 20, color: colors.ink, textAlign: "center", letterSpacing: 8 },
    error: { fontFamily: fonts.sans, color: colors.red, marginBottom: 12, fontSize: 12.5 },
    primaryBtn: { alignItems: "center", justifyContent: "center", padding: 15, borderRadius: 16, backgroundColor: colors.anthracite, marginTop: 4 },
    primaryBtnDisabled: { backgroundColor: colors.segmentOff },
    primaryBtnText: { fontFamily: fonts.sansBold, fontSize: 16, color: "#fff" },
    doneWrap: { alignItems: "center", gap: 12, paddingVertical: 26, paddingHorizontal: 10 },
    doneIcon: { width: 64, height: 64, borderRadius: 999, backgroundColor: colors.greenBg, alignItems: "center", justifyContent: "center" },
    doneTitle: { fontFamily: fonts.sansBold, fontSize: 19, color: colors.ink },
    doneSub: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2, textAlign: "center", maxWidth: 260 },
  });
}
