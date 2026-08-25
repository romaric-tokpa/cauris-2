import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ClotureSheet from "../../components/ClotureSheet";
import OperationSheet from "../../components/OperationSheet";
import ScreenFade from "../../components/ScreenFade";
import Reveal from "../../components/Reveal";
import MultiSegmentedBar from "../../components/MultiSegmentedBar";
import RingProgress from "../../components/RingProgress";
import SegmentedBar from "../../components/SegmentedBar";
import Tap from "../../components/Tap";
import OfflineBanner from "../../components/OfflineBanner";
import { apiFetch, UnauthorizedError } from "../../lib/api";
import { useAuth } from "../../lib/AuthContext";
import { autoCloseCycles } from "../../lib/cycleAutoClose";
import { computeCycleProgress } from "../../lib/cycleProgress";
import { currencySymbol } from "../../lib/currency";
import { fmt } from "../../lib/format";
import { fetchNotifications } from "../../lib/notifications";
import { cacheGet, cacheSet } from "../../lib/offlineCache";
import { useQueueLength } from "../../lib/offlineQueue";
import { maskAmount, useColors, usePrefs } from "../../lib/prefs";
import { setBadgeCount } from "../../lib/pushNotifications";
import { useProfilePhoto } from "../../lib/ProfileContext";
import { coffreColorsFor, fonts, type ThemeColors } from "../../lib/theme";
import { useCountUp } from "../../lib/useCountUp";

type DashboardResponse = {
  monthLabel: string;
  year: number;
  mm: string;
  kpis: { disponible: number };
  accountGroups: { title: string; subtotal: number; pctOfPatrimoine: number; accounts: { nom: string; solde: number; note?: string }[] }[];
};
type CoffreItem = { nom: string; epargne: number; objectif: number; pct: number };
type CoffresResponse = { coffres: CoffreItem[] };
type OperationsFeedResponse = { activeMonthMm: string; accounts: { nom: string; type: string }[] };

type Action = { label: string; icon: keyof typeof Feather.glyphMap; bg: string; c: string; onPress: () => void };

function greetingFor(): string {
  const h = new Date().getHours();
  if (h < 12) return "Bonjour,";
  if (h < 18) return "Bon après-midi,";
  return "Bonsoir,";
}

export default function AccueilScreen() {
  const { logout } = useAuth();
  const router = useRouter();
  const { hideAmounts, toggleHideAmounts } = usePrefs();
  const { photo } = useProfilePhoto();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const coffreColors = useMemo(() => coffreColorsFor(colors), [colors]);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [coffres, setCoffres] = useState<CoffresResponse | null>(null);
  const [ops, setOps] = useState<OperationsFeedResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [notifCount, setNotifCount] = useState(0);
  useEffect(() => {
    setBadgeCount(notifCount);
  }, [notifCount]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetType, setSheetType] = useState<"dépense" | "revenu" | "virement">("dépense");
  const [clotureOpen, setClotureOpen] = useState(false);
  const displayBalance = useCountUp(dashboard?.kpis.disponible ?? 0);
  const queueLength = useQueueLength();

  const load = useCallback(async () => {
    try {
      const fetchDashboard = async (): Promise<DashboardResponse> => {
        const r = await apiFetch("/api/dashboard");
        return r.json();
      };
      let d = await fetchDashboard();
      d = await autoCloseCycles(d, fetchDashboard);
      const [cRes, oRes] = await Promise.all([apiFetch("/api/coffres"), apiFetch("/api/operations")]);
      const [c, o] = await Promise.all([cRes.json(), oRes.json()]);
      setDashboard(d);
      setCoffres(c);
      setOps(o);
      setError(null);
      cacheSet("dashboard", d);
      cacheSet("coffres", c);
      cacheSet("operations", o);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      const [d, c, o] = await Promise.all([
        cacheGet<DashboardResponse>("dashboard"),
        cacheGet<CoffresResponse>("coffres"),
        cacheGet<OperationsFeedResponse>("operations"),
      ]);
      if (d && c && o) {
        setDashboard(d);
        setCoffres(c);
        setOps(o);
        setError(null);
      } else {
        setError("Impossible de charger les données — connecte-toi au moins une fois pour pouvoir travailler hors ligne.");
      }
    }
    fetchNotifications()
      .then((n) => setNotifCount(n.length))
      .catch(() => setNotifCount(0));
  }, [logout]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(() => {
    load();
  }, [queueLength, load]);

  async function onRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function openSheet(type: "dépense" | "revenu" | "virement") {
    setSheetType(type);
    setSheetOpen(true);
  }

  if (error) {
    return (
      <SafeAreaView style={styles.centered} edges={["top"]}>
        <Text style={styles.bodyText}>{error}</Text>
      </SafeAreaView>
    );
  }

  if (!dashboard || !coffres || !ops) {
    return (
      <SafeAreaView style={styles.centered} edges={["top"]}>
        <ActivityIndicator color={colors.anthracite} />
      </SafeAreaView>
    );
  }

  const actions: Action[] = [
    { label: "Dépense", icon: "arrow-down", bg: colors.redBg, c: colors.red, onPress: () => openSheet("dépense") },
    { label: "Revenu", icon: "arrow-up", bg: colors.greenBg, c: colors.green, onPress: () => openSheet("revenu") },
    { label: "Virement", icon: "repeat", bg: colors.blueBg, c: colors.blue, onPress: () => openSheet("virement") },
    { label: "Coffres", icon: "lock", bg: colors.orangeBg, c: colors.orange, onPress: () => router.push("/coffres") },
    { label: "Bourse", icon: "trending-up", bg: colors.violetBg, c: colors.violet, onPress: () => router.push("/bourse") },
    { label: "Budget", icon: "pie-chart", bg: colors.amberBg, c: colors.amber, onPress: () => router.push("/budget") },
    { label: "Prêt", icon: "credit-card", bg: colors.fillSoft, c: colors.acier, onPress: () => router.push("/pret") },
    { label: "Analyse", icon: "bar-chart-2", bg: colors.violetBg, c: colors.violet, onPress: () => router.push("/analyse") },
  ];

  const dispoGroup = dashboard.accountGroups.find((g) => g.title === "Comptes disponibles");
  const dispoAccounts = dispoGroup ? [...dispoGroup.accounts].sort((a, b) => b.solde - a.solde) : [];
  const cycleProgress = computeCycleProgress(dashboard.year, dashboard.mm);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScreenFade>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.anthracite} />}
      >
        <Reveal>
          <View style={styles.headerRow}>
            <View style={styles.identity}>
              <View style={styles.avatar}>
                {photo ? <Image source={{ uri: photo }} style={styles.avatarImg} /> : <Text style={styles.avatarText}>RT</Text>}
              </View>
              <View>
                <Text style={styles.greeting}>{greetingFor()}</Text>
                <Text style={styles.name}>Romaric</Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              <Tap style={styles.cyclePill} onPress={() => setClotureOpen(true)}>
                <RingProgress pct={cycleProgress.pct} color={colors.blue} size={40} />
                <View>
                  <Text style={styles.cycleLabel}>{dashboard.monthLabel}</Text>
                  <Text style={styles.cycleMeta}>
                    {cycleProgress.elapsedDays}/{cycleProgress.daysInMonth}j
                  </Text>
                </View>
              </Tap>
            </View>
          </View>
        </Reveal>

        <OfflineBanner />

        <Reveal delay={70}>
          <View style={styles.balanceCard}>
            <Tap style={styles.balanceToggle} onPress={toggleHideAmounts}>
              <Text style={styles.balanceLabel}>Comptes disponibles</Text>
              <Feather name={hideAmounts ? "eye-off" : "eye"} size={15} color={colors.muted} />
            </Tap>
            <Text style={styles.balanceValue}>
              {maskAmount(fmt(displayBalance), hideAmounts)} <Text style={styles.balanceUnit}>{currencySymbol()}</Text>
            </Text>

            {dispoAccounts.length ? (
              <View style={styles.compositionWrap}>
                <View style={styles.balanceDivider} />
                <MultiSegmentedBar parts={dispoAccounts.map((a, i) => ({ value: a.solde, color: coffreColors[i % coffreColors.length] }))} />
                <View style={styles.compositionList}>
                  {dispoAccounts.map((a, i) => (
                    <View key={a.nom} style={styles.compositionRow}>
                      <View style={styles.compositionLeft}>
                        <View style={[styles.compositionDot, { backgroundColor: coffreColors[i % coffreColors.length] }]} />
                        <Text style={styles.compositionNom} numberOfLines={1}>
                          {a.nom}
                        </Text>
                      </View>
                      <Text style={styles.compositionVal}>{maskAmount(fmt(a.solde), hideAmounts)}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </Reveal>

        <Reveal delay={140}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={[styles.sectionIcon, { backgroundColor: colors.orangeBg }]}>
                <Feather name="lock" size={12} color={colors.orange} />
              </View>
              <Text style={styles.sectionTitle}>Coffres actifs</Text>
            </View>
            <Tap onPress={() => router.push("/coffres")}>
              <Text style={styles.sectionLink}>Voir tout</Text>
            </Tap>
          </View>
          {coffres.coffres.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.coffresScroll}
              contentContainerStyle={styles.coffresContent}
              snapToInterval={222}
              decelerationRate="fast"
              snapToAlignment="start"
            >
              {coffres.coffres.map((c, i) => (
                <Tap key={c.nom} style={styles.coffreCard} onPress={() => router.push("/coffres")}>
                  <View style={styles.coffreCardHead}>
                    <View style={[styles.coffreDot, { backgroundColor: coffreColors[i % coffreColors.length] }]} />
                    <Text style={styles.coffreNom} numberOfLines={1}>
                      {c.nom}
                    </Text>
                  </View>
                  <View style={styles.coffreValRow}>
                    <Text style={styles.coffreVal} numberOfLines={1}>
                      <Text style={{ fontWeight: "700" }}>{maskAmount(fmt(c.epargne), hideAmounts)}</Text>
                      <Text style={styles.coffreValMuted}> / {fmt(c.objectif)}</Text>
                    </Text>
                    <Text style={styles.coffrePct} numberOfLines={1}>
                      {c.pct.toFixed(0)}%
                    </Text>
                  </View>
                  <SegmentedBar pct={c.pct} color={coffreColors[i % coffreColors.length]} />
                </Tap>
              ))}
            </ScrollView>
          ) : (
            <Tap style={styles.coffresEmpty} onPress={() => router.push("/coffres")}>
              <View style={styles.coffresEmptyIcon}>
                <Feather name="lock" size={18} color={colors.muted2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.coffresEmptyTitle}>Aucun coffre pour l'instant</Text>
                <Text style={styles.coffresEmptySub}>Créez-en un pour commencer à épargner</Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.muted2} />
            </Tap>
          )}
        </Reveal>

        <Reveal delay={210}>
          <View style={[styles.sectionTitleRow, { marginBottom: 12 }]}>
            <View style={[styles.sectionIcon, { backgroundColor: colors.blueBg }]}>
              <Feather name="zap" size={12} color={colors.blue} />
            </View>
            <Text style={styles.sectionTitle}>Actions rapides</Text>
          </View>
          <View style={styles.actionsGrid}>
            {actions.map((a) => (
              <Tap key={a.label} style={styles.actionItem} onPress={a.onPress}>
                <View style={[styles.actionIcon, { backgroundColor: a.bg }]}>
                  <Feather name={a.icon} size={20} color={a.c} />
                </View>
                <Text style={styles.actionLabel}>{a.label}</Text>
              </Tap>
            ))}
          </View>
        </Reveal>
      </ScrollView>
      </ScreenFade>

      <OperationSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={() => {
          setSheetOpen(false);
          load();
        }}
        onUnauthorized={logout}
        accounts={ops.accounts}
        activeMonthMm={ops.activeMonthMm}
        editing={null}
        initialType={sheetType}
      />
      <ClotureSheet
        visible={clotureOpen}
        onClose={() => setClotureOpen(false)}
        onClosed={() => {
          setClotureOpen(false);
          load();
        }}
        onUnauthorized={logout}
      />
    </SafeAreaView>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.screenBg },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.screenBg },
  bodyText: { fontFamily: fonts.sans, color: colors.ink },
  content: { padding: 20, paddingTop: 8, gap: 18 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  identity: { flexDirection: "row", alignItems: "center", gap: 13 },
  avatar: { width: 50, height: 50, borderRadius: 999, backgroundColor: colors.anthracite, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 15, color: "#fff" },
  avatarImg: { width: 50, height: 50 },
  greeting: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.muted },
  name: { fontFamily: fonts.sansBold, fontSize: 20, color: colors.ink, letterSpacing: -0.3 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  cyclePill: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  cycleLabel: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.ink },
  cycleMeta: { fontFamily: fonts.sans, fontSize: 10, color: colors.muted2, marginTop: 1 },
  balanceCard: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 26, paddingHorizontal: 22, paddingTop: 20, paddingBottom: 16 },
  balanceToggle: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  balanceLabel: { fontFamily: fonts.sansMedium, fontSize: 14, color: colors.muted },
  balanceValue: { fontFamily: fonts.monoBold, fontSize: 38, color: colors.ink, textAlign: "center", letterSpacing: -1.5, marginTop: 8, marginBottom: 18 },
  balanceUnit: { fontFamily: fonts.sans, fontSize: 20, color: colors.muted },
  compositionWrap: { gap: 12 },
  balanceDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.lineSoft },
  compositionList: { gap: 9 },
  compositionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  compositionLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 },
  compositionDot: { width: 8, height: 8, borderRadius: 4 },
  compositionNom: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 13, color: colors.ink },
  compositionVal: { fontFamily: fonts.mono, fontSize: 13, color: colors.muted },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionIcon: { width: 22, height: 22, borderRadius: 7, alignItems: "center", justifyContent: "center" },
  sectionTitle: { fontFamily: fonts.sansBold, fontSize: 17, color: colors.ink },
  sectionLink: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.orange },
  coffresScroll: { marginHorizontal: -20 },
  coffresContent: { paddingHorizontal: 20, gap: 12 },
  coffreCard: { minWidth: 210, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 20, padding: 16 },
  coffreCardHead: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 10 },
  coffreDot: { width: 8, height: 8, borderRadius: 4 },
  coffreNom: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.ink, flexShrink: 1 },
  coffreValRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 6, marginBottom: 12 },
  coffreVal: { fontFamily: fonts.mono, fontSize: 15, color: colors.ink, flexShrink: 1 },
  coffreValMuted: { color: colors.muted2 },
  coffrePct: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.muted },
  coffresEmpty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 18,
    padding: 14,
  },
  coffresEmptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.fillSoft, alignItems: "center", justifyContent: "center" },
  coffresEmptyTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.ink },
  coffresEmptySub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2, marginTop: 2 },
  actionsGrid: { flexDirection: "row", flexWrap: "wrap", backgroundColor: colors.fillSoft, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 6 },
  actionItem: { width: "25%", alignItems: "center", gap: 8, marginBottom: 10 },
  actionIcon: { width: 54, height: 54, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  actionLabel: { fontFamily: fonts.sansMedium, fontSize: 11.5, color: colors.ink, textAlign: "center" },
  });
}
