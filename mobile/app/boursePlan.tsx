import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import OverlayScreen from "../components/OverlayScreen";
import RingProgress from "../components/RingProgress";
import SegmentedBar from "../components/SegmentedBar";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { currencySymbol } from "../lib/currency";
import { fmt } from "../lib/format";
import { useColors } from "../lib/prefs";
import { coffreColorsFor, fonts, type ThemeColors } from "../lib/theme";
import { useCountUp } from "../lib/useCountUp";

type BourseScenario = { label: string; periode: string; rendementNetAnnuel: number };
type BourseYearStatus = "ouverte" | "cloturee";
type BoursePlanRow = {
  annee: number;
  age: number;
  versementMois: number;
  verseAnnee: number;
  verseCumule: number;
  capitalPessimiste: number;
  capitalCentral: number;
  capitalOptimiste: number;
  centralFcfa2026: number;
  tauxEffort: number;
  statut: BourseYearStatus;
};
type BourseMonthTracking = { mm: string; label: string; versementCible: number; epargneReelle: number | null; isBuyMonth: boolean };
type BourseDette = { id: string; label: string; cible: number; reel: number; montant: number; echeance: string; paid: boolean };
type AllocationSecteur = { secteur: string; ciblePct: number; titreSuggere: string; valeurActuelle: number; pctActuel: number; ecart: number; besoin: number };
type AllocationCibleResponse = { contribution: number; valorisationTotale: number; nonClasse: number; secteurs: AllocationSecteur[] };
type BoursePlanResponse = {
  info: { capitalDepart: number; dateCapitalDepart: string; anneeNaissance: number; tauxIRVM: number; fraisVersement: number; inflationAnnuelle: number; horizon: string };
  scenarios: { pessimiste: BourseScenario; central: BourseScenario; optimiste: BourseScenario };
  escalier: { annee: number; versementMois: number }[];
  summary: { annee: number; rowPlan: BoursePlanRow; versementCible: number; valorisationReelle: number; ecartVsCentral: number; epargneCoffre: number };
  plan: BoursePlanRow[];
  suiviMensuel: BourseMonthTracking[];
  dettes: BourseDette[];
  allocationCible: AllocationCibleResponse;
};

const TRAJECTOIRE_APERCU = 10;

export default function BoursePlanScreen() {
  const { logout } = useAuth();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const coffreColors = useMemo(() => coffreColorsFor(colors), [colors]);
  const [data, setData] = useState<BoursePlanResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [togglingYear, setTogglingYear] = useState<number | null>(null);
  const [payingDette, setPayingDette] = useState<string | null>(null);
  const displayValo = useCountUp(data?.summary.valorisationReelle ?? 0);
  const displayCoffre = useCountUp(data?.summary.epargneCoffre ?? 0);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch("/api/bourse/plan");
      setData(await res.json());
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger le plan Bourse.");
    }
  }, [logout]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleYear(row: BoursePlanRow) {
    setTogglingYear(row.annee);
    try {
      const nextStatus: BourseYearStatus = row.statut === "cloturee" ? "ouverte" : "cloturee";
      const res = await apiFetch("/api/bourse/plan/year", { method: "POST", body: JSON.stringify({ annee: row.annee, status: nextStatus }) });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setTogglingYear(null);
    }
  }

  async function markDettePaid(dette: BourseDette) {
    setPayingDette(dette.id);
    try {
      const res = await apiFetch("/api/bourse/plan/dette", { method: "POST", body: JSON.stringify({ id: dette.id, paid: true }) });
      if (res.ok) await load();
    } catch (e) {
      if (e instanceof UnauthorizedError) logout();
    } finally {
      setPayingDette(null);
    }
  }

  if (error) {
    return (
      <OverlayScreen title="Plan Bourse">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!data) {
    return (
      <OverlayScreen title="Plan Bourse">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  const { info, scenarios, escalier, summary, plan, suiviMensuel, dettes, allocationCible } = data;
  const enAvance = summary.ecartVsCentral >= 0;
  const maxScenario = Math.max(summary.rowPlan.capitalPessimiste, summary.rowPlan.capitalCentral, summary.rowPlan.capitalOptimiste, 1);
  const dernierePalier = escalier.reduce((acc, p) => (p.annee <= summary.annee ? p.annee : acc), escalier[0].annee);
  const visiblePlan = expanded ? plan : plan.slice(0, TRAJECTOIRE_APERCU);
  const dettesImpayees = dettes.filter((d) => !d.paid);
  const dettesReste = dettesImpayees.reduce((s, d) => s + d.montant, 0);

  return (
    <OverlayScreen title="Plan Bourse">
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.subtitle}>Capital de départ {fmt(info.capitalDepart)} {currencySymbol()} · horizon {info.horizon}</Text>

        <View style={styles.hero}>
          <Text style={styles.heroLabel}>Valorisation réelle du portefeuille</Text>
          <Text style={styles.heroValue}>
            {fmt(displayValo)} <Text style={styles.heroUnit}>{currencySymbol()}</Text>
          </Text>
          <View style={[styles.heroPl, { backgroundColor: enAvance ? colors.greenBg : colors.redBg }]}>
            <Feather name={enAvance ? "trending-up" : "trending-down"} size={12} color={enAvance ? colors.green : colors.red} />
            <Text style={[styles.heroPlText, { color: enAvance ? colors.green : colors.red }]}>
              {enAvance ? "+" : "−"}
              {fmt(Math.abs(summary.ecartVsCentral))} vs scénario central {summary.annee}
            </Text>
          </View>
        </View>

        <View style={styles.kpiRow}>
          <View style={styles.kpi}>
            <View style={styles.kpiHead}>
              <Text style={styles.kpiLabel}>Versement cible</Text>
              <View style={[styles.kpiIcon, { backgroundColor: colors.orangeBg }]}>
                <Feather name="target" size={11} color={colors.orange} />
              </View>
            </View>
            <Text style={styles.kpiVal}>{fmt(summary.versementCible)}/mois</Text>
          </View>
          <View style={styles.kpi}>
            <View style={styles.kpiHead}>
              <Text style={styles.kpiLabel}>Taux d&apos;effort</Text>
              <View style={[styles.kpiIcon, { backgroundColor: colors.blueBg }]}>
                <Feather name="percent" size={11} color={colors.blue} />
              </View>
            </View>
            <Text style={styles.kpiVal}>{Math.round(summary.rowPlan.tauxEffort * 1000) / 10}%</Text>
          </View>
          <View style={styles.kpi}>
            <View style={styles.kpiHead}>
              <Text style={styles.kpiLabel}>Âge</Text>
              <View style={[styles.kpiIcon, { backgroundColor: colors.fillSoft }]}>
                <Feather name="calendar" size={11} color={colors.muted} />
              </View>
            </View>
            <Text style={styles.kpiVal}>{summary.rowPlan.age} ans</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Les 3 scénarios · {summary.annee}</Text>
          {(
            [
              { key: "pessimiste", val: summary.rowPlan.capitalPessimiste, color: colors.acier },
              { key: "central", val: summary.rowPlan.capitalCentral, color: colors.orange },
              { key: "optimiste", val: summary.rowPlan.capitalOptimiste, color: colors.green },
            ] as const
          ).map((s) => {
            const sc = scenarios[s.key];
            return (
              <View key={s.key} style={styles.scenarioRow}>
                <View style={styles.scenarioHead}>
                  <Text style={styles.scenarioLabel}>{sc.label}</Text>
                  <Text style={styles.scenarioMeta}>
                    {sc.periode} · {(sc.rendementNetAnnuel * 100).toFixed(1)}%/an net
                  </Text>
                </View>
                <View style={styles.barWrap}>
                  <SegmentedBar pct={(s.val / maxScenario) * 100} color={s.color} />
                </View>
                <Text style={styles.scenarioVal}>
                  {fmt(s.val)} {currencySymbol()}
                  {s.key === "central" ? (
                    <Text style={styles.scenarioValMuted}>
                      {" "}
                      · ≈ {fmt(summary.rowPlan.centralFcfa2026)} {currencySymbol()} pouvoir d&apos;achat 2026
                    </Text>
                  ) : null}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Escalier de versements</Text>
          {escalier.map((p, i) => (
            <View key={p.annee} style={[styles.escalierRow, i === escalier.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.escalierAnnee}>{p.annee}</Text>
              <Text style={styles.escalierVal}>
                {fmt(p.versementMois)} {currencySymbol()}/mois
              </Text>
              {p.annee === dernierePalier ? (
                <View style={styles.escalierPill}>
                  <Text style={styles.escalierPillText}>Actuel</Text>
                </View>
              ) : null}
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Coffre « Épargne Bourse »</Text>
          <View style={styles.gaugeRow}>
            <RingProgress pct={(summary.epargneCoffre / (summary.versementCible * 3)) * 100} color={colors.violet} sub="épargné" size={84} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={styles.gm}>
                <Text style={styles.gmLabel}>Épargné</Text>
                <Text style={styles.gmVal}>
                  {fmt(displayCoffre)} {currencySymbol()}
                </Text>
              </View>
              <View style={styles.gm}>
                <Text style={styles.gmLabel}>Objectif trimestriel</Text>
                <Text style={styles.gmVal}>
                  {fmt(summary.versementCible * 3)} {currencySymbol()}
                </Text>
              </View>
            </View>
          </View>
          <Text style={styles.coffreSub}>Accumule 3 mois, puis achète</Text>

          <Text style={styles.suiviTitle}>Suivi mensuel · {summary.annee}</Text>
          {suiviMensuel.map((m, i) => (
            <View key={m.mm} style={[styles.moisRow, i === suiviMensuel.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[styles.moisIcon, { backgroundColor: m.isBuyMonth ? colors.violetBg : colors.fillSoft }]}>
                <Feather name={m.isBuyMonth ? "shopping-bag" : "plus"} size={12} color={m.isBuyMonth ? colors.violet : colors.muted} />
              </View>
              <View style={styles.moisLabelRow}>
                <Text style={styles.moisLabel}>{m.label}</Text>
                {m.isBuyMonth ? (
                  <View style={styles.moisAchatPill}>
                    <Text style={styles.moisAchatPillText}>Achat</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.moisVal}>
                {m.epargneReelle != null ? fmt(m.epargneReelle) : "—"} / {fmt(m.versementCible)} {currencySymbol()}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Allocation cible</Text>
          <Text style={styles.allocSub}>
            {fmt(allocationCible.contribution)} {currencySymbol()} disponibles à répartir par secteur
          </Text>
          {allocationCible.nonClasse > 0 ? (
            <Text style={styles.allocNonClasse}>
              {fmt(allocationCible.nonClasse)} {currencySymbol()} de positions sans secteur — assigne-le depuis Bourse.
            </Text>
          ) : null}
          {allocationCible.secteurs.map((s, i) => {
            return (
              <View key={s.secteur} style={[styles.allocRow, i === allocationCible.secteurs.length - 1 && { borderBottomWidth: 0 }]}>
                <View style={styles.allocHead}>
                  <Text style={styles.allocSecteur}>{s.secteur}</Text>
                  <Text style={styles.allocCiblePct}>Cible {Math.round(s.ciblePct * 100)}%</Text>
                </View>
                <View style={styles.barWrap}>
                  <SegmentedBar pct={(s.pctActuel / Math.max(s.ciblePct, 0.01)) * 100} color={coffreColors[i % coffreColors.length]} />
                </View>
                <View style={styles.allocFoot}>
                  <Text style={styles.allocActuel}>
                    Actuel {Math.round(s.pctActuel * 1000) / 10}% · {fmt(s.valeurActuelle)} {currencySymbol()}
                  </Text>
                  <Text style={styles.allocBesoin}>
                    À investir {fmt(s.besoin)} {currencySymbol()}
                  </Text>
                </View>
                <Text style={styles.allocPiste}>Piste : {s.titreSuggere}</Text>
              </View>
            );
          })}
        </View>

        {dettesImpayees.length > 0 ? (
          <>
            <View style={styles.detteAlert}>
              <View style={styles.detteAlertIcon}>
                <Feather name="alert-triangle" size={16} color={colors.anthracite} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.detteAlertTitle}>
                  {fmt(dettesReste)} {currencySymbol()} de retard
                </Text>
                <Text style={styles.detteAlertSub}>
                  Échéance dépassée (10 du mois suivant) · {dettesImpayees.length} mois impayé{dettesImpayees.length > 1 ? "s" : ""}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Mois en retard</Text>
            <View style={styles.listCard}>
              {dettes.map((d) => (
                <View key={d.id} style={styles.detteRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detteNom} numberOfLines={1}>
                      {d.label}
                    </Text>
                    <Text style={styles.detteMeta}>
                      Échéance {d.echeance} · {fmt(d.reel)} / {fmt(d.cible)} {currencySymbol()} épargné
                    </Text>
                  </View>
                  <Text style={styles.detteMontant}>
                    {fmt(d.montant)} {currencySymbol()}
                  </Text>
                  {d.paid ? (
                    <View style={styles.detteDonePill}>
                      <Text style={styles.detteDoneText}>Payé</Text>
                    </View>
                  ) : (
                    <Tap style={styles.detteBtn} onPress={() => markDettePaid(d)} disabled={payingDette === d.id}>
                      {payingDette === d.id ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.detteBtnText}>Payé</Text>}
                    </Tap>
                  )}
                </View>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>Trajectoire annuelle · {plan.length} ans</Text>
        <View style={styles.listCard}>
          {visiblePlan.map((row) => {
            const passe = row.annee < summary.annee;
            const cur = row.annee === summary.annee;
            const statutIcon = passe ? "check" : cur ? "clock" : "calendar";
            const statutColor = passe ? colors.muted2 : cur ? colors.orange : colors.blue;
            const statutBg = passe ? colors.fillSoft : cur ? colors.amberBg : colors.blueBg;
            return (
              <View key={row.annee} style={[styles.planRow, cur && { backgroundColor: colors.fillSoft }]}>
                <View style={[styles.planIcon, { backgroundColor: statutBg }]}>
                  <Feather name={statutIcon} size={13} color={statutColor} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.planLabel}>
                    {row.annee} · {row.age} ans
                  </Text>
                  <Text style={styles.planMeta}>
                    Versé cumulé {fmt(row.verseCumule)} {currencySymbol()}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.planTotal}>
                    {fmt(row.capitalCentral)} {currencySymbol()}
                  </Text>
                  {passe || cur ? (
                    <Tap
                      style={[styles.statutPill, row.statut === "cloturee" ? styles.statutPillClosed : styles.statutPillOpen]}
                      onPress={() => toggleYear(row)}
                      disabled={togglingYear === row.annee}
                    >
                      {togglingYear === row.annee ? (
                        <ActivityIndicator size="small" color={row.statut === "cloturee" ? colors.green : colors.blue} />
                      ) : (
                        <Text style={[styles.statutPillText, { color: row.statut === "cloturee" ? colors.green : colors.blue }]}>
                          {row.statut === "cloturee" ? "Clôturée" : "Ouverte"}
                        </Text>
                      )}
                    </Tap>
                  ) : (
                    <Text style={styles.planSub}>central</Text>
                  )}
                </View>
              </View>
            );
          })}
          {plan.length > TRAJECTOIRE_APERCU ? (
            <Tap style={styles.expandRow} onPress={() => setExpanded((v) => !v)}>
              <Text style={styles.expandText}>{expanded ? "Réduire" : `Voir les ${plan.length} ans`}</Text>
              <Feather name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.orange} />
            </Tap>
          ) : null}
        </View>
      </ScrollView>
    </OverlayScreen>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    errorText: { fontFamily: fonts.sans, color: colors.ink, padding: 20 },
    content: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
    subtitle: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.muted, marginTop: -6 },
    hero: { backgroundColor: colors.anthracite, borderRadius: 20, padding: 18 },
    heroLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
    heroValue: { fontFamily: fonts.monoBold, fontSize: 26, color: "#fff", marginTop: 2, marginBottom: 10, letterSpacing: -0.5 },
    heroUnit: { fontFamily: fonts.sans, fontSize: 14, color: colors.muted2 },
    heroPl: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
    heroPlText: { fontFamily: fonts.monoBold, fontSize: 12 },
    kpiRow: { flexDirection: "row", gap: 10 },
    kpi: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 13 },
    kpiHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, marginBottom: 6 },
    kpiIcon: { width: 20, height: 20, borderRadius: 7, alignItems: "center", justifyContent: "center" },
    kpiLabel: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.muted2, flexShrink: 1 },
    kpiVal: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink },
    card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, padding: 16 },
    cardTitle: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.ink, marginBottom: 12 },
    scenarioRow: { marginBottom: 12 },
    scenarioHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 5 },
    scenarioLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.ink },
    scenarioMeta: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.muted2 },
    barWrap: { marginBottom: 6 },
    scenarioVal: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink },
    scenarioValMuted: { fontFamily: fonts.mono, fontSize: 10.5, color: colors.muted2 },
    escalierRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.lineSoft,
    },
    escalierAnnee: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink, width: 44 },
    escalierVal: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.muted },
    escalierPill: { backgroundColor: colors.orangeBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
    escalierPillText: { fontFamily: fonts.sansSemiBold, fontSize: 10, color: colors.orange },
    gaugeRow: { flexDirection: "row", gap: 18, alignItems: "center", marginBottom: 10 },
    gm: { flexDirection: "row", justifyContent: "space-between" },
    gmLabel: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted },
    gmVal: { fontFamily: fonts.monoBold, fontSize: 12.5, color: colors.ink },
    coffreSub: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2, marginBottom: 16 },
    suiviTitle: {
      fontFamily: fonts.sans,
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 0.5,
      textTransform: "uppercase",
      color: colors.muted2,
      marginBottom: 8,
    },
    moisRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    moisIcon: { width: 24, height: 24, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    moisLabelRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 6 },
    moisLabel: { fontFamily: fonts.sansMedium, fontSize: 12.5, color: colors.ink },
    moisAchatPill: { backgroundColor: colors.violetBg, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
    moisAchatPillText: { fontFamily: fonts.sansSemiBold, fontSize: 9, color: colors.violet },
    moisVal: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.muted },
    statutPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 2, minHeight: 20, minWidth: 60, alignItems: "center", justifyContent: "center" },
    statutPillOpen: { backgroundColor: colors.blueBg },
    statutPillClosed: { backgroundColor: colors.greenBg },
    statutPillText: { fontFamily: fonts.sansSemiBold, fontSize: 10 },
    sectionTitle: { fontFamily: fonts.sans, fontSize: 12, fontWeight: "600", letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted2, marginBottom: -4 },
    listCard: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, overflow: "hidden" },
    planRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    planIcon: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center" },
    planLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.ink },
    planMeta: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.muted2, marginTop: 1 },
    planTotal: { fontFamily: fonts.monoBold, fontSize: 12.5, color: colors.ink },
    planSub: { fontFamily: fonts.sans, fontSize: 10, color: colors.muted2, marginTop: 1 },
    expandRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 13 },
    expandText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.orange },
    allocSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted, marginTop: -6, marginBottom: 10 },
    allocNonClasse: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.amber, marginBottom: 10 },
    allocRow: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    allocHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
    allocSecteur: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.ink },
    allocCiblePct: { fontFamily: fonts.mono, fontSize: 11.5, color: colors.muted2 },
    allocFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    allocActuel: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
    allocBesoin: { fontFamily: fonts.monoBold, fontSize: 12.5, color: colors.violet },
    allocPiste: { fontFamily: fonts.sans, fontSize: 10.5, color: colors.muted2, marginTop: 3 },
    detteAlert: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.amberBg, borderWidth: 1, borderColor: colors.hivis, borderRadius: 16, padding: 14 },
    detteAlertIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.hivis, alignItems: "center", justifyContent: "center" },
    detteAlertTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.ink },
    detteAlertSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted, marginTop: 2 },
    detteRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.lineSoft },
    detteNom: { fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
    detteMeta: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2, marginTop: 2 },
    detteMontant: { fontFamily: fonts.monoBold, fontSize: 15, color: colors.ink },
    detteBtn: { backgroundColor: colors.green, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999, minWidth: 56, alignItems: "center" },
    detteBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: "#fff" },
    detteDonePill: { backgroundColor: colors.greenBg, paddingHorizontal: 11, paddingVertical: 7, borderRadius: 999 },
    detteDoneText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.green },
  });
}
