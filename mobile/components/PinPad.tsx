import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { fonts, type ThemeColors } from "../lib/theme";

const PIN_LENGTH = 6;

type Props = {
  colors: ThemeColors;
  /** Doit lever une Error(message) en cas d'échec — le message est affiché tel quel. */
  onSubmit: (pin: string) => Promise<void>;
  autoFocus?: boolean;
};

/**
 * Saisie du code PIN à 6 chiffres — points + clavier numérique natif (overlay transparent, voir
 * commentaire sur `overlayInput`), soumission automatique au 6e chiffre. Partagé par login.tsx (vraie
 * connexion) et BiometricGate.tsx (repli quand la biométrie échoue ou est indisponible) : les deux
 * écrans doivent proposer exactement la même saisie, pas juste un bouton biométrique sans secours.
 */
export default function PinPad({ colors, onSubmit, autoFocus = true }: Props) {
  const styles = pinStyles(colors);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    if (!autoFocus) return;
    // `autoFocus` seul est peu fiable sur iOS quand le champ apparaît pendant une transition —
    // un focus() différé après le montage déclenche le clavier de façon plus fiable.
    const id = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(id);
  }, [autoFocus]);

  async function handleSubmit(candidate: string) {
    if (candidate.length !== PIN_LENGTH || loading) return;
    setError(null);
    setLoading(true);
    try {
      await onSubmit(candidate);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Code incorrect.");
      setPin("");
    } finally {
      setLoading(false);
    }
  }

  function onChangePin(v: string) {
    const digits = v.replace(/\D/g, "").slice(0, PIN_LENGTH);
    setPin(digits);
    setError(null);
    if (digits.length === PIN_LENGTH) handleSubmit(digits);
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.dotsWrap}>
        <View style={styles.dotsRow} pointerEvents="none">
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <View key={i} style={[styles.dot, i < pin.length && styles.dotFilled, error && styles.dotError]} />
          ))}
        </View>
        <TextInput
          ref={inputRef}
          style={styles.overlayInput}
          value={pin}
          onChangeText={onChangePin}
          keyboardType="number-pad"
          maxLength={PIN_LENGTH}
          autoFocus={autoFocus}
          secureTextEntry
          caretHidden
          editable={!loading}
        />
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable style={[styles.button, pin.length !== PIN_LENGTH && styles.buttonDisabled]} onPress={() => handleSubmit(pin)} disabled={pin.length !== PIN_LENGTH || loading}>
        {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Entrer</Text>}
      </Pressable>
    </View>
  );
}

function pinStyles(colors: ThemeColors) {
  return StyleSheet.create({
    wrap: { width: "100%", alignItems: "center" },
    dotsWrap: { marginBottom: 22 },
    dotsRow: { flexDirection: "row", gap: 16, padding: 8 },
    dot: { width: 16, height: 16, borderRadius: 999, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.25)" },
    dotFilled: { backgroundColor: colors.orange, borderColor: colors.orange },
    dotError: { borderColor: colors.onDarkRed },
    // Recouvre exactement la rangée de points visuels : tout le tapotement va directement au
    // TextInput natif (au lieu d'un focus() manuel via un Pressable séparé), pour un déclenchement
    // du clavier plus fiable. `color: transparent` plutôt que `opacity: 0` sur tout le champ :
    // un champ totalement transparent (opacity 0) peut ne jamais déclencher le clavier sur iOS.
    overlayInput: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, color: "transparent", backgroundColor: "transparent" },
    errorText: { fontFamily: fonts.sans, fontSize: 13, color: colors.onDarkRed, marginBottom: 12, textAlign: "center" },
    button: { width: "100%", alignItems: "center", padding: 15, borderRadius: 16, backgroundColor: colors.orange },
    buttonDisabled: { opacity: 0.5 },
    buttonText: { color: "#fff", fontSize: 16, fontFamily: fonts.sansBold },
  });
}
