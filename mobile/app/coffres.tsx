import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import CoffreSheet, { type EditableCoffre } from "../components/CoffreSheet";
import OverlayScreen, { OverlayActionButton } from "../components/OverlayScreen";
import RingProgress from "../components/RingProgress";
import Sheet from "../components/Sheet";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { currencySymbol } from "../lib/currency";
import { fmt } from "../lib/format";
import { maskAmount, useColors, usePrefs } from "../lib/prefs";
import { coffreColorsFor, fonts, type ThemeColors } from "../lib/theme";
import { useCountUp } from "../lib/useCountUp";

type CoffreItem = { id: string; nom: string; epargne: number; objectif: number; bloque: boolean; pct: number; rank: string; status: "done" | "warn" | "normal"; note?: string };

/** Couleur du badge de rang : done > bloque > warn (⚠ explicite) > normal (neutre, pas une alerte). */
function coffreBadgeColors(c: CoffreItem, colors: ThemeColors): { color: string; backgroundColor: string } {
  if (c.status === "done") return { color: colors.green, backgroundColor: colors.greenBg };
  if (c.bloque) return { color: colors.blue, backgroundColor: colors.blueBg };
  if (c.status === "warn") return { color: colors.amber, backgroundColor: colors.amberBg };
  return { color: colors.acier, backgroundColor: colors.fillSoft };
}
type DetteItem = { id: string; nom: string; montant: number; retrait?: string; echeance?: string; paid: boolean; source: "seed" | "manuel" | "auto"; compte?: string; repayCompte?: string };
type CoffresResponse = {
  overview: { total: number; accessible: number; bloquee: number };
  coffres: CoffreItem[];
  detteReste: number;
  dettes: DetteItem[];
  dettesNote?: string;
  accounts: { nom: string; type: string }[];
};

const DETTE_HISTORY_LIMIT = 4;

export default function CoffresScreen() {
  const { logout } = useAuth();
  const router = useRouter();
  const { hideAmounts } = usePrefs();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const coffreColors = useMemo(() => coffreColorsFor(colors), [colors]);
  const [data, setData] = useState<CoffresResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<EditableCoffre | null>(null);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [payTarget, setPayTarget] = useState<DetteItem | null>(null);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [reordering, setReordering] = useState(false);
  const displayTotal = useCountUp(data?.overview.total ?? 0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/coffres");
      setData(await res.json());
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger les coffres.");
    }
  }, [logout]);

  useEffect(() => {
    load();
  }, [load]);

  /** Dette seed : purement déclarative, aucun compte de remboursement à choisir. */
  async function markPaidSeed(d: DetteItem) {
    setPayingId(d.id);
    try {
      const res = await apiFetch(`/api/coffres/dettes/${d.id}`, { method: "PATCH", body: JSON.stringify({ paid: true }) });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setPayingId(null);
    }
  }

  /** Dette utilisateur : le remboursement crédite un vrai compte, choisi dans la feuille compte-picker. */
  async function confirmPaid(compte: string) {
    if (!payTarget) return;
    const d = payTarget;
    setPayTarget(null);
    setPayingId(d.id);
    try {
      const res = await apiFetch(`/api/coffres/dettes/${d.id}`, { method: "PATCH", body: JSON.stringify({ paid: true, compte }) });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setPayingId(null);
    }
  }

  function confirmDeleteDette(d: DetteItem) {
    Alert.alert("Supprimer du historique", `« ${d.nom} » sera retirée de l'historique des remboursements. L'opération elle-même reste dans le journal.`, [
      { text: "Annuler", style: "cancel" },
      { text: "Supprimer", style: "destructive", onPress: () => deleteDette(d) },
    ]);
  }

  async function deleteDette(d: DetteItem) {
    setDeletingId(d.id);
    try {
      const res = await apiFetch(`/api/coffres/dettes/${d.id}`, { method: "DELETE" });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setDeletingId(null);
    }
  }

  function openNew() {
    setEditing(null);
    setSheetOpen(true);
  }

  function openEdit(c: CoffreItem) {
    setEditing({ id: c.id, nom: c.nom, objectif: c.objectif });
    setSheetOpen(true);
  }

  /**
   * Échange deux coffres adjacents et persiste le nouvel ordre — mise à jour optimiste, annulée par
   * un rechargement si l'appel échoue. Bloqué pendant qu'une requête est en vol (`reordering`) :
   * deux appels concurrents pourraient arriver au serveur dans le désordre et faire gagner le PATCH
   * le plus ancien, redonnant l'impression qu'un déplacement n'a servi à rien.
   */
  async function moveCoffre(index: number, dir: -1 | 1) {
    if (!data || reordering) return;
    const j = index + dir;
    if (j < 0 || j >= data.coffres.length) return;
    const arr = [...data.coffres];
    [arr[index], arr[j]] = [arr[j], arr[index]];
    setData({ ...data, coffres: arr });
    setReordering(true);
    try {
      const res = await apiFetch("/api/coffres/order", { method: "PATCH", body: JSON.stringify({ order: arr.map((c) => c.id) }) });
      if (!res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      await load();
    } finally {
      setReordering(false);
    }
  }

  if (error) {
    return (
      <OverlayScreen title="Coffres & dettes">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!data) {
    return (
      <OverlayScreen title="Coffres & dettes">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  const unpaidDettes = data.dettes.filter((d) => !d.paid);
  const paidDettes = data.dettes.filter((d) => d.paid);
  const paidVisible = historyExpanded ? paidDettes : paidDettes.slice(0, DETTE_HISTORY_LIMIT);
  const disponibleAccounts = data.accounts.filter((a) => a.type === "disponible");
  const epargneAccounts = data.accounts.filter((a) => a.type !== "disponible");

  return (
    <OverlayScreen title="Coffres & dettes" action={<OverlayActionButton label="Coffre" onPress={openNew} />}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>Épargne totale</Text>
          <Text style={styles.heroValue}>
            {maskAmount(fmt(displayTotal), hideAmounts)} <Text style={styles.heroUnit}>{currencySymbol()}</Text>
          </Text>
          <View style={styles.heroStatsRow}>
            <View>
              <Text style={styles.heroStatLabel}>Accessible</Text>
              <Text style={[styles.heroStatValue, { color: colors.onDarkGreen }]}>{maskAmount(fmt(data.overview.accessible), hideAmounts)}</Text>
            </View>
            <View>
              <Text style={styles.heroStatLabel}>Bloquée</Text>
              <Text style={[styles.heroStatValue, { color: colors.onDarkMuted }]}>{maskAmount(fmt(data.overview.bloquee), hideAmounts)}</Text>
            </View>
          </View>
          {data.overview.total > 0 ? (
            <View style={styles.heroBar}>
              <View style={[styles.heroBarSeg, { flex: Math.max(data.overview.accessible, 0.001), backgroundColor: colors.onDarkGreen }]} />
              <View style={[styles.heroBarSeg, { flex: Math.max(data.overview.bloquee, 0.001), backgroundColor: colors.onDarkMuted }]} />
            </View>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>Coffres · {data.coffres.length}</Text>
        {data.coffres.length ? (
          data.coffres.map((c, i) => (
            <Tap key={c.id} style={styles.coffreCard} onPress={() => openEdit(c)}>
              <RingProgress pct={c.pct} color={coffreColors[i % coffreColors.length]} size={66} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.coffreHead}>
                  <Text style={styles.coffreNom} numberOfLines={1}>
                    {c.nom}
                  </Text>
                  <Text style={[styles.coffreRank, coffreBadgeColors(c, colors)]}>{c.rank}</Text>
                </View>
                <Text style={styles.coffreVal}>
                  <Text style={{ fontWeight: "700" }}>{maskAmount(fmt(c.epargne), hideAmounts)}</Text>
                  <Text style={{ color: colors.muted2 }}>
                    {" "}
                    / {fmt(c.objectif)} {currencySymbol()}
                  </Text>
                </Text>
                {c.status === "done" ? (
                  <View style={styles.coffreDoneRow}>
                    <Feather name="check-circle" size={12} color={colors.green} />
                    <Text style={styles.coffreDoneText}>Objectif atteint</Text>
                  </View>
                ) : (
                  <Text style={styles.coffreReste}>
                    Reste {maskAmount(fmt(Math.max(c.objectif - c.epargne, 0)), hideAmounts)} {currencySymbol()}
                  </Text>
                )}
                {c.id === "Épargne Bourse" ? (
                  <Tap
                    style={styles.planLink}
                    onPress={(e) => {
                      e.stopPropagation();
                      router.push("/boursePlan");
                    }}
                  >
                    <Feather name="trending-up" size={11} color={colors.violet} />
                    <Text style={styles.planLinkText}>Voir le Plan Bourse</Text>
                  </Tap>
                ) : null}
              </View>
              <View style={styles.reorderCol}>
                <Tap
                  style={styles.reorderBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    moveCoffre(i, -1);
                  }}
                  disabled={i === 0 || reordering}
                  hitSlop={4}
                >
                  <Feather name="chevron-up" size={16} color={i === 0 ? colors.segmentOff : colors.muted2} />
                </Tap>
                <Tap
                  style={styles.reorderBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    moveCoffre(i, 1);
                  }}
                  disabled={i === data.coffres.length - 1 || reordering}
                  hitSlop={4}
                >
                  <Feather name="chevron-down" size={16} color={i === data.coffres.length - 1 ? colors.segmentOff : colors.muted2} />
                </Tap>
              </View>
            </Tap>
          ))
        ) : (
          <Tap style={styles.coffresEmpty} onPress={openNew}>
            <View style={styles.coffresEmptyIcon}>
              <Feather name="lock" size={18} color={colors.muted2} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.coffresEmptyTitle}>Aucun coffre pour l&apos;instant</Text>
              <Text style={styles.coffresEmptySub}>Touchez « + Coffre » pour créer le premier</Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted2} />
          </Tap>
        )}

        {data.detteReste > 0 ? (
          <View style={styles.detteAlert}>
            <View style={styles.detteAlertIcon}>
              <Feather name="alert-triangle" size={16} color={colors.anthracite} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.detteAlertTitle}>
                {fmt(data.detteReste)} {currencySymbol()} à rembourser
              </Text>
              <Text style={styles.detteAlertSub}>Échéance la plus proche · {unpaidDettes[0]?.echeance ?? "—"}</Text>
            </View>
          </View>
        ) : null}

        {data.dettesNote ? (
          <View style={styles.detteNoteBox}>
            <Feather name="info" size={12} color={colors.muted2} />
            <Text style={styles.detteNoteText}>{data.dettesNote}</Text>
          </View>
        ) : null}

        {unpaidDettes.length ? (
          <View>
            <Text style={styles.sectionTitle}>Dettes à rembourser · {unpaidDettes.length}</Text>
            <View style={{ gap: 10 }}>
              {unpaidDettes.map((d) => (
                <View key={d.id} style={styles.detteCard}>
                  <View style={styles.detteIconWrap}>
                    <Feather name="corner-down-left" size={16} color={colors.violet} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.detteNom} numberOfLines={1}>
                      {d.nom}
                    </Text>
                    <View style={styles.detteMetaRow}>
                      <Feather name="calendar" size={11} color={colors.muted2} />
                      <Text style={styles.detteMeta}>Échéance {d.echeance ?? "—"}</Text>
                    </View>
                  </View>
                  <View style={styles.detteAction}>
                    <Text style={styles.detteMontant}>{fmt(d.montant)}</Text>
                    <Tap style={styles.detteBtn} onPress={() => (d.source === "seed" ? markPaidSeed(d) : setPayTarget(d))} disabled={payingId === d.id}>
                      {payingId === d.id ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.detteBtnText}>Rembourser</Text>}
                    </Tap>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {paidDettes.length ? (
          <View>
            <Text style={styles.sectionTitle}>Historique des remboursements · {paidDettes.length}</Text>
            <View style={{ gap: 10 }}>
              {paidVisible.map((d) => (
                <View key={d.id} style={[styles.detteCard, styles.detteCardDone]}>
                  <View style={[styles.detteIconWrap, { backgroundColor: colors.greenBg }]}>
                    <Feather name="check" size={16} color={colors.green} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.detteNom, { color: colors.muted }]} numberOfLines={1}>
                      {d.nom}
                    </Text>
                    <View style={styles.detteMetaRow}>
                      <Feather name="arrow-down-left" size={11} color={colors.muted2} />
                      <Text style={styles.detteMeta}>{d.repayCompte ? `Sur ${d.repayCompte}` : "Remboursée"}</Text>
                    </View>
                  </View>
                  <Text style={[styles.detteMontant, { color: colors.muted2 }]}>{fmt(d.montant)}</Text>
                  {d.source !== "seed" ? (
                    <Tap style={styles.detteDeleteBtn} onPress={() => confirmDeleteDette(d)} disabled={deletingId === d.id} hitSlop={6}>
                      {deletingId === d.id ? <ActivityIndicator color={colors.red} size="small" /> : <Feather name="trash-2" size={15} color={colors.red} />}
                    </Tap>
                  ) : null}
                </View>
              ))}
              {paidDettes.length > DETTE_HISTORY_LIMIT ? (
                <Tap style={styles.historyMoreBtn} onPress={() => setHistoryExpanded((v) => !v)}>
                  <Text style={styles.historyMoreText}>{historyExpanded ? "Voir moins" : `Voir plus (${paidDettes.length - DETTE_HISTORY_LIMIT})`}</Text>
                  <Feather name={historyExpanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted2} />
                </Tap>
              ) : null}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <CoffreSheet
        visible={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          setSheetOpen(false);
          setEditing(null);
          load();
        }}
        onUnauthorized={logout}
        editing={editing}
      />

      <Sheet visible={!!payTarget} onClose={() => setPayTarget(null)} title="Rembourser la dette">
        {payTarget ? (
          <View style={styles.repaySummary}>
            <View style={styles.repaySummaryIcon}>
              <Feather name="corner-down-left" size={16} color={colors.violet} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.repaySummaryNom} numberOfLines={1}>
                {payTarget.nom}
              </Text>
              {payTarget.compte ? <Text style={styles.repaySummarySub}>Dépense d&apos;origine sur {payTarget.compte}</Text> : null}
            </View>
            <Text style={styles.repaySummaryMontant}>{fmt(payTarget.montant)}</Text>
          </View>
        ) : null}

        {disponibleAccounts.length ? (
          <>
            <Text style={styles.acctGroupLabel}>Comptes courants</Text>
            {disponibleAccounts.map((a) => (
              <Tap key={a.nom} style={[styles.acctPickRow, a.nom === payTarget?.compte && styles.acctPickRowActive]} onPress={() => confirmPaid(a.nom)}>
                <Text style={styles.acctPickLabel}>{a.nom}</Text>
                {a.nom === payTarget?.compte ? <Feather name="check" size={18} color={colors.orange} /> : null}
              </Tap>
            ))}
          </>
        ) : null}

        {epargneAccounts.length ? (
          <>
            <Text style={styles.acctGroupLabel}>Épargne</Text>
            {epargneAccounts.map((a) => (
              <Tap key={a.nom} style={[styles.acctPickRow, a.nom === payTarget?.compte && styles.acctPickRowActive]} onPress={() => confirmPaid(a.nom)}>
                <Text style={styles.acctPickLabel}>{a.nom}</Text>
                {a.nom === payTarget?.compte ? <Feather name="check" size={18} color={colors.orange} /> : null}
              </Tap>
            ))}
          </>
        ) : null}
      </Sheet>
    </OverlayScreen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
  errorText: { fontFamily: fonts.sans, color: colors.ink, padding: 20 },
  content: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
  hero: { backgroundColor: colors.anthracite, borderRadius: 22, padding: 20 },
  heroLabel: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2 },
  heroValue: { fontFamily: fonts.monoBold, fontSize: 30, color: "#fff", letterSpacing: -1, marginTop: 4, marginBottom: 16 },
  heroUnit: { fontFamily: fonts.sans, fontSize: 15, color: colors.muted2 },
  heroStatsRow: { flexDirection: "row", gap: 24 },
  heroStatLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
  heroStatValue: { fontFamily: fonts.monoBold, fontSize: 15, marginTop: 2 },
  heroBar: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", gap: 3, marginTop: 16 },
  heroBarSeg: { borderRadius: 3 },
  coffreCard: { flexDirection: "row", gap: 12, alignItems: "center", backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 20, padding: 16 },
  reorderCol: { gap: 2 },
  reorderBtn: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  coffreHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
  coffreNom: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.ink, flexShrink: 1 },
  coffreRank: { fontFamily: fonts.sansSemiBold, fontSize: 10, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  coffreVal: { fontFamily: fonts.mono, fontSize: 14, color: colors.ink, marginTop: 4 },
  coffreReste: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2, marginTop: 2 },
  coffreDoneRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  coffreDoneText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.green },
  planLink: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", marginTop: 6 },
  planLinkText: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.violet },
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
  detteAlert: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.amberBg, borderWidth: 1, borderColor: colors.hivis, borderRadius: 16, padding: 14 },
  detteAlertIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.hivis, alignItems: "center", justifyContent: "center" },
  detteAlertTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.ink },
  detteAlertSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted, marginTop: 2 },
  sectionTitle: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted2, marginBottom: 6, marginTop: 4 },
  detteNoteBox: { flexDirection: "row", gap: 8, backgroundColor: colors.fillSoft, borderRadius: 14, padding: 12 },
  detteNoteText: { flex: 1, fontFamily: fonts.sans, fontSize: 12, color: colors.muted, lineHeight: 17 },
  detteCard: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, padding: 14 },
  detteCardDone: { opacity: 0.85 },
  detteIconWrap: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.violetBg, alignItems: "center", justifyContent: "center" },
  detteNom: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.ink },
  detteMetaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 3 },
  detteMeta: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
  detteAction: { alignItems: "flex-end", gap: 7 },
  detteMontant: { fontFamily: fonts.monoBold, fontSize: 14.5, color: colors.ink },
  detteBtn: { backgroundColor: colors.violet, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, minWidth: 88, alignItems: "center" },
  detteBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: "#fff" },
  detteDeleteBtn: { width: 32, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: colors.redBg },
  historyMoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingVertical: 10 },
  historyMoreText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.muted2 },
  repaySummary: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.fillSoft, borderRadius: 16, padding: 14, marginBottom: 18 },
  repaySummaryIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.violetBg, alignItems: "center", justifyContent: "center" },
  repaySummaryNom: { fontFamily: fonts.sansSemiBold, fontSize: 14.5, color: colors.ink },
  repaySummarySub: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2, marginTop: 2 },
  repaySummaryMontant: { fontFamily: fonts.monoBold, fontSize: 16, color: colors.ink },
  acctGroupLabel: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted2, marginTop: 12, marginBottom: 2 },
  acctPickRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 13, paddingHorizontal: 4, borderRadius: 12 },
  acctPickRowActive: { backgroundColor: colors.fillSoft },
  acctPickLabel: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
  });
}
