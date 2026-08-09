import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import CauriMark from "../components/CauriMark";
import ForgotPinSheet from "../components/ForgotPinSheet";
import { useAuth } from "../lib/AuthContext";
import { colors, fonts } from "../lib/theme";

const PIN_LENGTH = 6;

export default function LoginScreen() {
  const { login } = useAuth();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const inputRef = useRef<TextInput>(null);

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  useEffect(() => {
    // `autoFocus` seul est peu fiable sur iOS quand le champ apparaît pendant une transition
    // (Stack.Protected qui bascule vers /login, animation d'entrée de cet écran) : le clavier
    // ne se déclenche pas toujours. Un focus() différé après le montage résout ce cas.
    const id = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(id);
  }, []);

  async function handleSubmit(candidate: string) {
    if (candidate.length !== PIN_LENGTH || loading) return;
    setError(null);
    setLoading(true);
    try {
      await login(candidate);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connexion impossible.");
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
    <LinearGradient colors={["#23282E", "#1C2025", "#141619"]} style={styles.shell}>
      <KeyboardAvoidingView style={styles.shell} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <StatusBar style="light" />
        <Animated.View style={[styles.content, { opacity, transform: [{ translateY }] }]}>
          <CauriMark />
          <Text style={styles.title}>Cauris</Text>
          <Text style={styles.subtitle}>Votre trésorerie, au cauri près</Text>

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
              autoFocus
              secureTextEntry
              caretHidden
              editable={!loading}
            />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <Pressable style={[styles.button, pin.length !== PIN_LENGTH && styles.buttonDisabled]} onPress={() => handleSubmit(pin)} disabled={pin.length !== PIN_LENGTH || loading}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Entrer</Text>}
          </Pressable>

          <Pressable onPress={() => setForgotOpen(true)} hitSlop={10} style={styles.forgotBtn}>
            <Text style={styles.forgotText}>Code PIN oublié ?</Text>
          </Pressable>
        </Animated.View>
      </KeyboardAvoidingView>

      <ForgotPinSheet visible={forgotOpen} onClose={() => setForgotOpen(false)} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, alignItems: "center", justifyContent: "center", padding: 34 },
  content: { width: "100%", maxWidth: 380, alignItems: "center", gap: 10 },
  title: { fontFamily: fonts.sansBold, fontWeight: "800", fontSize: 30, color: "#fff", letterSpacing: -0.5, marginTop: 14 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: "#8A9098", marginBottom: 30 },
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
  forgotBtn: { marginTop: 18 },
  forgotText: { fontFamily: fonts.sansMedium, fontSize: 13, color: "#8A9098", textDecorationLine: "underline" },
});
