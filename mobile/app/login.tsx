import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import CauriMark from "../components/CauriMark";
import ForgotPinSheet from "../components/ForgotPinSheet";
import PinPad from "../components/PinPad";
import { useAuth } from "../lib/AuthContext";
import { colors, fonts } from "../lib/theme";

export default function LoginScreen() {
  const { login } = useAuth();
  const [forgotOpen, setForgotOpen] = useState(false);

  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(14)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [opacity, translateY]);

  return (
    <LinearGradient colors={["#23282E", "#1C2025", "#141619"]} style={styles.shell}>
      <KeyboardAvoidingView style={styles.shell} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <StatusBar style="light" />
        <Animated.View style={[styles.content, { opacity, transform: [{ translateY }] }]}>
          <View style={styles.markWrap}>
            <View style={styles.markGlow} />
            <CauriMark />
          </View>
          <Text style={styles.title}>Cauris</Text>
          <Text style={styles.subtitle}>Votre trésorerie, au cauri près</Text>

          <PinPad colors={colors} onSubmit={login} />

          <Pressable onPress={() => setForgotOpen(true)} hitSlop={10} style={styles.forgotBtn}>
            <Feather name="help-circle" size={13} color="#8A9098" />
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
  markWrap: { alignItems: "center", justifyContent: "center" },
  markGlow: { position: "absolute", width: 96, height: 96, borderRadius: 48, backgroundColor: "rgba(226,84,26,0.12)" },
  title: { fontFamily: fonts.sansBold, fontWeight: "800", fontSize: 30, color: "#fff", letterSpacing: -0.5, marginTop: 14 },
  subtitle: { fontFamily: fonts.sans, fontSize: 14, color: "#8A9098", marginBottom: 30 },
  forgotBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 18 },
  forgotText: { fontFamily: fonts.sansMedium, fontSize: 13, color: "#8A9098", textDecorationLine: "underline" },
});
