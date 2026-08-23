import { Feather } from "@expo/vector-icons";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import OverlayScreen from "../components/OverlayScreen";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { useColors } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";

type ChatBlock =
  | { type: "text"; text: string }
  | { type: "stats"; items: { label: string; value: string; tone: "neutral" | "positive" | "negative" }[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "callout"; tone: "info" | "warning" | "success"; text: string };

type ChatMessage = { role: "user"; content: string } | { role: "assistant"; blocks: ChatBlock[] };

const SUGGESTIONS = ["Combien j'ai dépensé ce mois ?", "Où en est mon épargne ?", "Mes dernières dépenses Transport"];

/** Réduit les blocs d'une réponse précédente à du texte brut — sert uniquement à réinjecter le contexte de la conversation dans la requête suivante, jamais affiché tel quel. */
function flattenBlocks(blocks: ChatBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === "text") return b.text;
      if (b.type === "callout") return b.text;
      if (b.type === "stats") return b.items.map((it) => `${it.label} : ${it.value}`).join(" · ");
      if (b.type === "list") return b.items.map((it, i) => (b.ordered ? `${i + 1}. ${it}` : `- ${it}`)).join("\n");
      return "";
    })
    .join("\n\n");
}

function toneColor(colors: ThemeColors, tone: "neutral" | "positive" | "negative") {
  if (tone === "positive") return colors.green;
  if (tone === "negative") return colors.red;
  return colors.ink;
}

function calloutColors(colors: ThemeColors, tone: "info" | "warning" | "success") {
  if (tone === "warning") return { bg: colors.orangeBg, c: colors.orange, icon: "alert-triangle" as const };
  if (tone === "success") return { bg: colors.greenBg, c: colors.green, icon: "check-circle" as const };
  return { bg: colors.blueBg, c: colors.blue, icon: "info" as const };
}

function BlockView({ block, colors, styles }: { block: ChatBlock; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  if (block.type === "text") {
    return <Text style={styles.blockText}>{block.text}</Text>;
  }
  if (block.type === "stats") {
    return (
      <View style={styles.statsGrid}>
        {block.items.map((it, i) => (
          <View key={i} style={styles.statTile}>
            <Text style={styles.statLabel} numberOfLines={2}>
              {it.label}
            </Text>
            <Text style={[styles.statValue, { color: toneColor(colors, it.tone) }]} numberOfLines={1}>
              {it.value}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  if (block.type === "list") {
    return (
      <View style={styles.listBlock}>
        {block.items.map((it, i) => (
          <View key={i} style={styles.listRow}>
            <View style={styles.listBadge}>{block.ordered ? <Text style={styles.listBadgeText}>{i + 1}</Text> : <View style={styles.listDot} />}</View>
            <Text style={styles.listText}>{it}</Text>
          </View>
        ))}
      </View>
    );
  }
  const cc = calloutColors(colors, block.tone);
  return (
    <View style={[styles.callout, { backgroundColor: cc.bg }]}>
      <Feather name={cc.icon} size={15} color={cc.c} />
      <Text style={[styles.calloutText, { color: cc.c }]}>{block.text}</Text>
    </View>
  );
}

function AssistantReply({ blocks, colors, styles }: { blocks: ChatBlock[]; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  return (
    <View style={styles.replyCard}>
      <View style={styles.replyHeader}>
        <View style={styles.replyIcon}>
          <Feather name="cpu" size={11} color={colors.green} />
        </View>
        <Text style={styles.replyHeaderText}>Tokpa Intelligence</Text>
      </View>
      <View style={{ gap: 12 }}>
        {blocks.map((b, i) => (
          <BlockView key={i} block={b} colors={colors} styles={styles} />
        ))}
      </View>
    </View>
  );
}

export default function ChatScreen() {
  const { logout } = useAuth();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

  async function send(text: string) {
    const content = text.trim();
    if (!content || sending) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setError(null);
    setSending(true);
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    try {
      const wireMessages = next.map((m) => (m.role === "user" ? { role: "user", content: m.content } : { role: "assistant", content: flattenBlocks(m.blocks) }));
      const res = await apiFetch("/api/ai/chat", { method: "POST", body: JSON.stringify({ messages: wireMessages }) });
      if (!res.ok) {
        setError("Je n'ai pas pu répondre — réessaie dans un instant.");
        return;
      }
      const data: { blocks: ChatBlock[] } = await res.json();
      setMessages((cur) => [...cur, { role: "assistant", blocks: data.blocks }]);
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Échec de la connexion — vérifie ta connexion.");
    } finally {
      setSending(false);
    }
  }

  return (
    <OverlayScreen title="Tokpa Intelligence">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
          {messages.length === 0 ? (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="cpu" size={22} color={colors.green} />
              </View>
              <Text style={styles.emptyTitle}>Interroge tes finances</Text>
              <Text style={styles.emptySub}>Pose une question en langage naturel — les réponses s'appuient sur tes vraies données.</Text>
              <View style={styles.suggestions}>
                {SUGGESTIONS.map((s) => (
                  <Tap key={s} style={styles.suggestionChip} onPress={() => send(s)}>
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Tap>
                ))}
              </View>
            </View>
          ) : (
            messages.map((m, i) =>
              m.role === "user" ? (
                <View key={i} style={[styles.bubbleRow, styles.bubbleRowUser]}>
                  <View style={styles.bubbleUser}>
                    <Text style={styles.bubbleTextUser}>{m.content}</Text>
                  </View>
                </View>
              ) : (
                <View key={i} style={[styles.bubbleRow, styles.bubbleRowAssistant]}>
                  <AssistantReply blocks={m.blocks} colors={colors} styles={styles} />
                </View>
              ),
            )
          )}
          {sending ? (
            <View style={[styles.bubbleRow, styles.bubbleRowAssistant]}>
              <View style={styles.typingCard}>
                <ActivityIndicator size="small" color={colors.green} />
              </View>
            </View>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </ScrollView>

        <View style={styles.composer}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder="Pose ta question…"
            placeholderTextColor={colors.muted2}
            multiline
            editable={!sending}
            onSubmitEditing={() => send(input)}
          />
          <Tap style={[styles.sendBtn, (!input.trim() || sending) && styles.sendBtnDisabled]} onPress={() => send(input)} disabled={!input.trim() || sending}>
            <Feather name="arrow-up" size={18} color="#fff" />
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </OverlayScreen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    list: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 18, gap: 12, flexGrow: 1 },
    empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 40, gap: 8 },
    emptyIcon: { width: 52, height: 52, borderRadius: 18, backgroundColor: colors.greenBg, alignItems: "center", justifyContent: "center", marginBottom: 4 },
    emptyTitle: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.ink },
    emptySub: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2, textAlign: "center", lineHeight: 19, maxWidth: 280 },
    suggestions: { gap: 8, marginTop: 16, width: "100%" },
    suggestionChip: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 14 },
    suggestionText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.ink },

    bubbleRow: { flexDirection: "row" },
    bubbleRowUser: { justifyContent: "flex-end" },
    bubbleRowAssistant: { justifyContent: "flex-start" },

    bubbleUser: { maxWidth: "82%", backgroundColor: colors.anthracite, borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
    bubbleTextUser: { fontFamily: fonts.sans, fontSize: 14.5, color: "#fff", lineHeight: 20 },

    typingCard: {
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.lineSoft,
      borderRadius: 16,
      borderBottomLeftRadius: 4,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },

    replyCard: {
      maxWidth: "94%",
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.lineSoft,
      borderRadius: 16,
      borderBottomLeftRadius: 4,
      padding: 14,
    },
    replyHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
    replyIcon: { width: 18, height: 18, borderRadius: 6, backgroundColor: colors.greenBg, alignItems: "center", justifyContent: "center" },
    replyHeaderText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.muted2, textTransform: "uppercase", letterSpacing: 0.4 },

    blockText: { fontFamily: fonts.sans, fontSize: 14.5, color: colors.ink, lineHeight: 21 },

    statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    statTile: { flexBasis: "47%", flexGrow: 1, backgroundColor: colors.fillSoft, borderRadius: 12, padding: 10 },
    statLabel: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.muted2, marginBottom: 3 },
    statValue: { fontFamily: fonts.monoBold, fontSize: 14.5 },

    listBlock: { gap: 8 },
    listRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    listBadge: { width: 20, height: 20, borderRadius: 999, backgroundColor: colors.fillSoft, alignItems: "center", justifyContent: "center", marginTop: 1 },
    listBadgeText: { fontFamily: fonts.sansBold, fontSize: 10.5, color: colors.ink },
    listDot: { width: 5, height: 5, borderRadius: 999, backgroundColor: colors.muted },
    listText: { flex: 1, fontFamily: fonts.sans, fontSize: 14, color: colors.ink, lineHeight: 20 },

    callout: { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 12, padding: 11 },
    calloutText: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 19 },

    error: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.red, textAlign: "center" },
    composer: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 10,
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.lineSoft,
      backgroundColor: colors.screenBg,
    },
    input: {
      flex: 1,
      maxHeight: 100,
      backgroundColor: colors.paper,
      borderWidth: 1,
      borderColor: colors.lineSoft,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 10,
      fontFamily: fonts.sans,
      fontSize: 14.5,
      color: colors.ink,
    },
    sendBtn: { width: 40, height: 40, borderRadius: 999, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" },
    sendBtnDisabled: { opacity: 0.4 },
  });
}
