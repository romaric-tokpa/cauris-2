import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import OverlayScreen, { OverlayActionButton } from "../components/OverlayScreen";
import PaiementSheet, { type PaiementTarget } from "../components/PaiementSheet";
import RecrutementSheet, { type EditableRecrutement } from "../components/RecrutementSheet";
import RingProgress from "../components/RingProgress";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { currencySymbol } from "../lib/currency";
import { fmt } from "../lib/format";
import { maskAmount, useColors, usePrefs } from "../lib/prefs";
import { fonts, type ThemeColors } from "../lib/theme";
import { useCountUp } from "../lib/useCountUp";

type RecrutementItem = {
  id: string;
  client: string;
  poste: string;
  salaireBrut: number;
  tauxFacturation: number;
  partPct: number;
  dateSucces: string;
  statutPaiement: "a_venir" | "payee";
  montantRecu: number;
  datePaiement?: string;
  montantFacture: number;
  commissionTotale: number;
  commission: number;
  joursDepuisSucces: number | null;
  delaiPaiementJours: number | null;
};
type RecrutementsResponse = {
  items: RecrutementItem[];
  summary: { aVenir: number; payee: number; totalAttendu: number };
};

function tauxLabel(t: number): string {
  return t === 1.5 ? "1,5x" : "1x";
}

export default function RecrutementsScreen() {
  const { logout } = useAuth();
  const { hideAmounts } = usePrefs();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [data, setData] = useState<RecrutementsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<EditableRecrutement | null>(null);
  const [paiementTarget, setPaiementTarget] = useState<PaiementTarget | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const displayAVenir = useCountUp(data?.summary.aVenir ?? 0);

  const stats = useMemo(() => {
    if (!data) return null;
    const items = data.items;
    const paidWithDelay = items.filter((r) => r.statutPaiement === "payee" && r.delaiPaiementJours != null);
    const delaiMoyen = paidWithDelay.length ? Math.round(paidWithDelay.reduce((s, r) => s + (r.delaiPaiementJours ?? 0), 0) / paidWithDelay.length) : null;

    const parClient = new Map<string, { total: number; count: number }>();
    items.forEach((r) => {
      const cur = parClient.get(r.client) ?? { total: 0, count: 0 };
      cur.total += r.statutPaiement === "payee" ? r.montantRecu : r.commission;
      cur.count += 1;
      parClient.set(r.client, cur);
    });
    const topClients = Array.from(parClient, ([client, v]) => ({ client, ...v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);

    const pctPaye = data.summary.totalAttendu > 0 ? Math.min(100, (data.summary.payee / data.summary.totalAttendu) * 100) : 0;

    const payeesItems = items.filter((r) => r.statutPaiement === "payee");
    const ecartTotal = payeesItems.reduce((s, r) => s + (r.montantRecu - r.commission), 0);

    return { delaiMoyen, topClients, pctPaye, ecartTotal, nbPayees: payeesItems.length };
  }, [data]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/recrutements");
      setData(await res.json());
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger les recrutements.");
    }
  }, [logout]);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setSheetOpen(true);
  }
  function openEdit(r: RecrutementItem) {
    setEditing({
      id: r.id,
      client: r.client,
      poste: r.poste,
      salaireBrut: r.salaireBrut,
      tauxFacturation: r.tauxFacturation,
      partPct: r.partPct,
      dateSucces: r.dateSucces,
    });
    setSheetOpen(true);
  }

  function confirmAnnulerPaiement(r: RecrutementItem) {
    Alert.alert("Annuler le paiement", `Remettre « ${r.client} — ${r.poste} » en commission à venir ?`, [
      { text: "Annuler", style: "cancel" },
      { text: "Confirmer", style: "destructive", onPress: () => annulerPaiement(r) },
    ]);
  }

  async function annulerPaiement(r: RecrutementItem) {
    setBusyId(r.id);
    try {
      const res = await apiFetch(`/api/recrutements/${r.id}`, { method: "PATCH", body: JSON.stringify({ statutPaiement: "a_venir" }) });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setBusyId(null);
    }
  }

  if (error) {
    return (
      <OverlayScreen title="Commissions recrutement">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!data || !stats) {
    return (
      <OverlayScreen title="Commissions recrutement">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  const aVenir = data.items.filter((r) => r.statutPaiement === "a_venir");
  const payees = data.items.filter((r) => r.statutPaiement === "payee");

  return (
    <OverlayScreen title="Commissions recrutement" action={<OverlayActionButton label="Recrutement" onPress={openNew} />}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>Commissions à venir</Text>
          <Text style={styles.heroValue}>
            {maskAmount(fmt(displayAVenir), hideAmounts)} <Text style={styles.heroUnit}>{currencySymbol()}</Text>
          </Text>
          <View style={styles.heroStatsRow}>
            <View>
              <Text style={styles.heroStatLabel}>Payées</Text>
              <Text style={[styles.heroStatValue, { color: colors.onDarkGreen }]}>{maskAmount(fmt(data.summary.payee), hideAmounts)}</Text>
            </View>
            <View>
              <Text style={styles.heroStatLabel}>Total attendu</Text>
              <Text style={[styles.heroStatValue, { color: colors.onDarkMuted }]}>{maskAmount(fmt(data.summary.totalAttendu), hideAmounts)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.analyseCard}>
          <RingProgress pct={stats.pctPaye} color={colors.green} sub="payé" size={84} />
          <View style={{ flex: 1, gap: 10 }}>
            <View>
              <Text style={styles.metaLabel}>Délai moyen de paiement</Text>
              <Text style={styles.metaValue}>{stats.delaiMoyen != null ? `${stats.delaiMoyen} jour${stats.delaiMoyen > 1 ? "s" : ""}` : "—"}</Text>
            </View>
            <View>
              <Text style={styles.metaLabel}>Meilleur client</Text>
              <Text style={styles.metaValue} numberOfLines={1}>
                {stats.topClients[0]?.client ?? "—"}
              </Text>
            </View>
            {stats.nbPayees > 0 ? (
              <View>
                <Text style={styles.metaLabel}>Écart vs estimation</Text>
                <Text style={[styles.metaValue, { color: stats.ecartTotal === 0 ? colors.ink : stats.ecartTotal > 0 ? colors.green : colors.red }]}>
                  {stats.ecartTotal === 0 ? "Conforme" : `${stats.ecartTotal > 0 ? "+" : "−"}${fmt(Math.abs(stats.ecartTotal))} ${currencySymbol()}`}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <View style={styles.kpiHead}>
              <Text style={styles.kpiLabel}>Recrutements</Text>
              <View style={[styles.kpiIcon, { backgroundColor: colors.blueBg }]}>
                <Feather name="briefcase" size={13} color={colors.blue} />
              </View>
            </View>
            <Text style={styles.kpiVal}>{data.items.length}</Text>
          </View>
          <View style={styles.kpi}>
            <View style={styles.kpiHead}>
              <Text style={styles.kpiLabel}>Clients</Text>
              <View style={[styles.kpiIcon, { backgroundColor: colors.violetBg }]}>
                <Feather name="users" size={13} color={colors.violet} />
              </View>
            </View>
            <Text style={styles.kpiVal}>{new Set(data.items.map((r) => r.client)).size}</Text>
          </View>
        </View>

        {stats.topClients.length ? (
          <View>
            <Text style={styles.sectionTitle}>Meilleurs clients</Text>
            <View style={styles.card}>
              {stats.topClients.map((c, i) => (
                <View key={c.client} style={styles.row}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankBadgeText}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {c.client}
                    </Text>
                    <Text style={styles.rowSub}>
                      {c.count} recrutement{c.count > 1 ? "s" : ""}
                    </Text>
                  </View>
                  <Text style={styles.rowAmount}>{maskAmount(fmt(c.total), hideAmounts)}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Commissions à venir · {aVenir.length}</Text>
        {aVenir.length ? (
          <View style={styles.card}>
            {aVenir.map((r) => (
              <Tap key={r.id} style={styles.row} onPress={() => openEdit(r)}>
                <View style={[styles.rowIcon, { backgroundColor: colors.orangeBg }]}>
                  <Feather name="clock" size={15} color={colors.orange} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.client} — {r.poste}
                  </Text>
                  <View style={styles.rowMetaLine}>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      Facturé {fmt(r.montantFacture)} {currencySymbol()} · {tauxLabel(r.tauxFacturation)}
                    </Text>
                    <Text style={styles.partPill}>{r.partPct}%</Text>
                  </View>
                </View>
                <View style={{ alignItems: "flex-end", marginRight: 10 }}>
                  <Text style={styles.rowAmount}>{maskAmount(fmt(r.commission), hideAmounts)}</Text>
                  <Text style={[styles.rowStat, { color: colors.orange }]}>Impayée · {r.joursDepuisSucces ?? "–"} j</Text>
                </View>
                <Tap
                  style={styles.actionBtnGreen}
                  onPress={(e) => {
                    e.stopPropagation();
                    setPaiementTarget({ id: r.id, client: r.client, poste: r.poste, commission: r.commission });
                  }}
                >
                  <Text style={styles.actionBtnText}>Payée</Text>
                </Tap>
              </Tap>
            ))}
          </View>
        ) : (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Feather name="inbox" size={18} color={colors.muted2} />
            </View>
            <Text style={styles.empty}>Aucune commission en attente.</Text>
          </View>
        )}

        <Text style={styles.sectionTitle}>Commissions payées · {payees.length}</Text>
        {payees.length ? (
          <View style={styles.card}>
            {payees.map((r) => (
              <Tap key={r.id} style={styles.row} onPress={() => openEdit(r)}>
                <View style={[styles.rowIcon, { backgroundColor: colors.greenBg }]}>
                  <Feather name="check" size={15} color={colors.green} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.client} — {r.poste}
                  </Text>
                  <View style={styles.rowMetaLine}>
                    <Text style={styles.rowSub} numberOfLines={1}>
                      Reçue le {r.datePaiement ?? "—"}
                    </Text>
                    <Text style={styles.partPill}>{r.partPct}%</Text>
                  </View>
                </View>
                <View style={{ alignItems: "flex-end", marginRight: 10 }}>
                  <Text style={styles.rowAmount}>{maskAmount(fmt(r.montantRecu), hideAmounts)}</Text>
                  <Text style={[styles.rowStat, { color: colors.green }]}>Payée en {r.delaiPaiementJours ?? "–"} j</Text>
                  {r.montantRecu !== r.commission ? (
                    <Text style={[styles.rowStat, { color: r.montantRecu > r.commission ? colors.green : colors.red }]}>
                      {r.montantRecu > r.commission ? "+" : "−"}
                      {fmt(Math.abs(r.montantRecu - r.commission))} vs estimé
                    </Text>
                  ) : null}
                </View>
                <Tap
                  style={styles.undoBtn}
                  onPress={(e) => {
                    e.stopPropagation();
                    confirmAnnulerPaiement(r);
                  }}
                  disabled={busyId === r.id}
                  hitSlop={6}
                >
                  {busyId === r.id ? <ActivityIndicator size="small" color={colors.muted2} /> : <Feather name="rotate-ccw" size={15} color={colors.muted2} />}
                </Tap>
              </Tap>
            ))}
          </View>
        ) : (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Feather name="check-circle" size={18} color={colors.muted2} />
            </View>
            <Text style={styles.empty}>Aucune commission payée pour l&apos;instant.</Text>
          </View>
        )}
      </ScrollView>

      <RecrutementSheet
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
      <PaiementSheet
        visible={!!paiementTarget}
        onClose={() => setPaiementTarget(null)}
        onSaved={() => {
          setPaiementTarget(null);
          load();
        }}
        onUnauthorized={logout}
        target={paiementTarget}
      />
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
    analyseCard: { flexDirection: "row", gap: 18, alignItems: "center", backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 20, padding: 18 },
    metaLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
    metaValue: { fontFamily: fonts.monoBold, fontSize: 16, color: colors.ink, marginTop: 2 },
    kpiRow: { flexDirection: "row", gap: 10 },
    kpi: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 13 },
    kpiHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 },
    kpiIcon: { width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    kpiLabel: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
    kpiVal: { fontFamily: fonts.monoBold, fontSize: 15, color: colors.ink },
    sectionTitle: { fontFamily: fonts.sans, fontSize: 12, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted2, marginBottom: 6, marginTop: 4 },
    card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, overflow: "hidden" },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    rankBadge: { width: 26, height: 26, borderRadius: 999, backgroundColor: colors.fillSoft, alignItems: "center", justifyContent: "center" },
    rankBadgeText: { fontFamily: fonts.monoBold, fontSize: 12, color: colors.acier },
    rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.ink },
    rowMetaLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
    rowSub: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2, flexShrink: 1 },
    partPill: { fontFamily: fonts.sansSemiBold, fontSize: 10, color: colors.blue, backgroundColor: colors.blueBg, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
    rowAmount: { fontFamily: fonts.monoBold, fontSize: 14, color: colors.ink },
    rowStat: { fontFamily: fonts.sansSemiBold, fontSize: 10, marginTop: 2 },
    actionBtnGreen: { backgroundColor: colors.green, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 999, minWidth: 62, alignItems: "center" },
    actionBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: "#fff" },
    undoBtn: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
    emptyWrap: { alignItems: "center", gap: 10, marginTop: 4, marginBottom: 4 },
    emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.fillSoft, alignItems: "center", justifyContent: "center" },
    empty: { fontFamily: fonts.sans, fontSize: 13, color: colors.muted2, textAlign: "center" },
  });
}
