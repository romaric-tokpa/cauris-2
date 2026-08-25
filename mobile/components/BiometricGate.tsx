import { Feather } from "@expo/vector-icons";
import * as LocalAuthentication from "expo-local-authentication";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Ellipse } from "react-native-svg";
import PinPad from "./PinPad";
import { useAuth } from "../lib/AuthContext";
import { fonts, type ThemeColors } from "../lib/theme";

type Props = { colors: ThemeColors; onUnlock: () => void };

function CauriMark({ size = 46 }: { size?: number }) {
  return (
    <Svg width={size} height={(size * 66) / 70} viewBox="0 0 70 66">
      <Ellipse cx={35} cy={52} rx={26} ry={8} fill="#6C737B" />
      <Ellipse cx={35} cy={40} rx={24} ry={8} fill="#9199A3" />
      <Ellipse cx={35} cy={28} rx={20} ry={7} fill="#F2C200" />
      <Ellipse cx={35} cy={17} rx={15} ry={6} fill="#F5F3EF" />
    </Svg>
  );
}

/**
 * Verrou biométrique au lancement de l'app quand le réglage est actif (voir reglages.tsx). Rendu à
 * la place de la Stack tant qu'il n'est pas franchi. La saisie du code PIN reste toujours visible en
 * repli (PinPad) — avant, un échec ou une annulation de Face/Touch ID (mauvais éclairage, visage
 * couvert...) laissait l'utilisateur bloqué entre « Réessayer » la biométrie et « Se déconnecter »,
 * sans aucun moyen de rentrer simplement dans l'app avec son code.
 */
export default function BiometricGate({ colors, onUnlock }: Props) {
  const { login, logout } = useAuth();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const attempt = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        // La biométrie a été retirée après activation du réglage : on ne peut pas
        // bloquer l'accès indéfiniment à un appareil que l'utilisateur contrôle déjà.
        onUnlock();
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: "Déverrouiller Cauris", cancelLabel: "Utiliser le code" });
      if (result.success) {
        onUnlock();
      } else {
        setError("Authentification annulée ou échouée.");
      }
    } finally {
      setChecking(false);
    }
  }, [onUnlock]);

  useEffect(() => {
    attempt();
  }, [attempt]);

  async function handlePinSubmit(pin: string) {
    await login(pin);
    onUnlock();
  }

  return (
    <View style={styles.shell}>
      <CauriMark />
      <Text style={styles.title}>Cauris</Text>
      <Text style={styles.subtitle}>Déverrouillage biométrique requis</Text>

      <View style={styles.content}>
        <View style={styles.bioStatus}>
          {checking ? (
            <ActivityIndicator color="#fff" style={{ marginTop: 24 }} />
          ) : (
            <>
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
              <Pressable style={styles.retryBtn} onPress={attempt}>
                <Feather name="unlock" size={15} color="#fff" />
                <Text style={styles.retryBtnText}>Réessayer Face/Touch ID</Text>
              </Pressable>
            </>
          )}
        </View>

        <View style={styles.divider}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>ou entrer le code</Text>
          <View style={styles.dividerLine} />
        </View>

        <PinPad colors={colors} onSubmit={handlePinSubmit} autoFocus={false} />

        <Pressable onPress={logout} hitSlop={10} style={{ marginTop: 18 }}>
          <Text style={styles.logoutText}>Se déconnecter</Text>
        </Pressable>
      </View>
    </View>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    shell: { flex: 1, alignItems: "center", justifyContent: "center", padding: 34, backgroundColor: colors.anthracite },
    content: { width: "100%", maxWidth: 380, alignItems: "center" },
    title: { fontFamily: fonts.sansBold, fontWeight: "800", fontSize: 26, color: "#fff", letterSpacing: -0.5, marginTop: 14 },
    subtitle: { fontFamily: fonts.sans, fontSize: 14, color: "#8A9098", marginTop: 4 },
    bioStatus: { alignItems: "center", minHeight: 56, justifyContent: "center", marginTop: 18 },
    errorText: { fontFamily: fonts.sans, fontSize: 13, color: colors.onDarkRed, marginBottom: 10, textAlign: "center" },
    retryBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, backgroundColor: colors.orange },
    retryBtnText: { color: "#fff", fontSize: 14, fontFamily: fonts.sansBold },
    divider: { flexDirection: "row", alignItems: "center", gap: 10, width: "100%", maxWidth: 320, marginTop: 20, marginBottom: 20 },
    dividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.15)" },
    dividerText: { fontFamily: fonts.sans, fontSize: 11.5, color: "#8A9098", textTransform: "uppercase", letterSpacing: 0.5 },
    logoutText: { fontFamily: fonts.sans, fontSize: 13, color: "#8A9098", textDecorationLine: "underline" },
  });
}
