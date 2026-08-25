import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import Chip from "../components/Chip";
import { ChipScroller } from "../components/FormField";
import OverlayScreen from "../components/OverlayScreen";
import RingProgress from "../components/RingProgress";
import SegmentedBar from "../components/SegmentedBar";
import Sheet from "../components/Sheet";
import Tap from "../components/Tap";
import { apiFetch, UnauthorizedError } from "../lib/api";
import { useAuth } from "../lib/AuthContext";
import { currencySymbol } from "../lib/currency";
import { fmt } from "../lib/format";
import { useColors } from "../lib/prefs";
import { coffreColorsFor, fonts, type ThemeColors } from "../lib/theme";
import { useCountUp } from "../lib/useCountUp";

type Cat = { label: string; value: number };
type SavingsRatePoint = { key: string; label: string; revenuCumule: number; epargneTotale: number; tauxPct: number };
type SavingsRateSeries = { mensuel: SavingsRatePoint[]; trimestriel: SavingsRatePoint[]; semestriel: SavingsRatePoint[]; annuel: SavingsRatePoint[] };
type SavingsRatePeriod = keyof SavingsRateSeries;
type AdvancedStats = {
  nbDepenses: number;
  ticketMoyen: number;
  ticketMedian: number;
  plusGrosseDepense: { lib: string; cat?: string; montant: number } | null;
  concentrationTop3Pct: number;
  microPct: number;
  microCount: number;
  grosPct: number;
  grosCount: number;
  repartitionPeriodePct: { debut: number; milieu: number; fin: number };
  fraisPct: number;
  compteLePlusUtilise: { nom: string; montant: number } | null;
  joursActifs: number;
  depensesParJourActif: number;
};
type PilotMonth = {
  id: string;
  label: string;
  isActive: boolean;
  revenu: number;
  depense: number;
  net: number;
  tauxPct: number;
  depCategories: Cat[];
  revCategories: Cat[];
  epargneReelTauxPct: number;
  advanced: AdvancedStats;
};
type PilotResponse = { months: PilotMonth[] };
type CoffresResponse = { coffres: { nom: string; pct: number }[] };

type AllocationSecteur = { secteur: string; ciblePct: number; valeurActuelle: number };
type BoursePlanSummary = { annee: number; versementCible: number; valorisationReelle: number; ecartVsCentral: number; epargneCoffre: number };
type BourseDette = { id: string; montant: number; paid: boolean };
type BoursePlanResponse = {
  summary: BoursePlanSummary;
  dettes: BourseDette[];
  allocationCible: { contribution: number; nonClasse: number; secteurs: AllocationSecteur[] };
};

type AnnualMonth = {
  mm: string;
  monthName: string;
  label: string;
  hasData: boolean;
  revenu: number;
  depense: number;
  net: number;
  tauxPct: number;
  epargneFin: number;
  epargneCroissance: number;
  tauxReelPct: number;
};
type AnnualCat = { label: string; value: number; pct: number };
type AnnualResponse = {
  year: number;
  availableYears: number[];
  months: AnnualMonth[];
  totals: { revenu: number; depense: number; net: number; tauxPct: number };
  epargne: { totale: number; debutAnnee: number; croissance: number; tauxPct: number };
  bourse: { achatsAnnee: number; ventesAnnee: number; dividendesAnnee: number; valorisationActuelle: number; investiActuel: number; plusValueLatente: number; plusValuePct: number };
  depCategories: AnnualCat[];
  revCategories: AnnualCat[];
  bestMonth: AnnualMonth | null;
  worstMonth: AnnualMonth | null;
  monthsWithData: number;
  advanced: AdvancedStats;
};

const MOIS_ABBR: Record<string, string> = {
  "01": "Jan",
  "02": "Fév",
  "03": "Mar",
  "04": "Avr",
  "05": "Mai",
  "06": "Jun",
  "07": "Jul",
  "08": "Aoû",
  "09": "Sep",
  "10": "Oct",
  "11": "Nov",
  "12": "Déc",
};

function NoData({ colors, styles }: { colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  return (
    <View style={styles.emptyWrap}>
      <Feather name="bar-chart-2" size={20} color={colors.muted} />
      <Text style={styles.empty}>Aucune donnée.</Text>
    </View>
  );
}

const BARS_LIMIT = 4;

function ShowMoreToggle({ expanded, hiddenCount, onPress, colors, styles }: { expanded: boolean; hiddenCount: number; onPress: () => void; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  return (
    <Tap style={styles.showMoreBtn} onPress={onPress}>
      <Text style={styles.showMoreText}>{expanded ? "Voir moins" : `Voir plus (${hiddenCount})`}</Text>
      <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
    </Tap>
  );
}

function AnnualBars({ items, color, colors, styles }: { items: AnnualCat[]; color: string; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return <NoData colors={colors} styles={styles} />;
  const max = items[0].value;
  const visible = expanded ? items : items.slice(0, BARS_LIMIT);
  return (
    <View style={{ gap: 12 }}>
      {visible.map((c) => (
        <View key={c.label}>
          <View style={styles.barHead}>
            <Text style={styles.barLabel} numberOfLines={1}>
              {c.label}
            </Text>
            <Text style={styles.barVal}>
              {fmt(c.value)} <Text style={styles.barPct}>· {c.pct}%</Text>
            </Text>
          </View>
          <SegmentedBar pct={(c.value / max) * 100} color={color} />
        </View>
      ))}
      {items.length > BARS_LIMIT ? (
        <ShowMoreToggle expanded={expanded} hiddenCount={items.length - BARS_LIMIT} onPress={() => setExpanded((v) => !v)} colors={colors} styles={styles} />
      ) : null}
    </View>
  );
}

function Bars({ items, color, colors, styles }: { items: Cat[]; color: string; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return <NoData colors={colors} styles={styles} />;
  const max = items[0].value;
  const visible = expanded ? items : items.slice(0, BARS_LIMIT);
  return (
    <View style={{ gap: 12 }}>
      {visible.map((c) => (
        <View key={c.label}>
          <View style={styles.barHead}>
            <Text style={styles.barLabel} numberOfLines={1}>
              {c.label}
            </Text>
            <Text style={styles.barVal}>{fmt(c.value)}</Text>
          </View>
          <SegmentedBar pct={(c.value / max) * 100} color={color} />
        </View>
      ))}
      {items.length > BARS_LIMIT ? (
        <ShowMoreToggle expanded={expanded} hiddenCount={items.length - BARS_LIMIT} onPress={() => setExpanded((v) => !v)} colors={colors} styles={styles} />
      ) : null}
    </View>
  );
}

const RHYTHM_SEGMENTS: { key: "debut" | "milieu" | "fin"; label: string }[] = [
  { key: "debut", label: "1 – 10" },
  { key: "milieu", label: "11 – 20" },
  { key: "fin", label: "21 – fin" },
];

function RhythmCard({ pct, colors, styles }: { pct: AdvancedStats["repartitionPeriodePct"]; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  const segColors = [colors.orange, colors.blue, colors.violet];
  const max = Math.max(pct.debut, pct.milieu, pct.fin, 1);
  const topIdx = [pct.debut, pct.milieu, pct.fin].reduce((best, v, i, arr) => (v > arr[best] ? i : best), 0);

  return (
    <View style={styles.card}>
      <View style={styles.advHead}>
        <View style={[styles.kpiIcon, { width: 26, height: 26, borderRadius: 9, backgroundColor: colors.fillSoft }]}>
          <Feather name="clock" size={13} color={colors.acier} />
        </View>
        <Text style={[styles.cardTitle, { marginBottom: 0 }]}>Rythme du mois</Text>
      </View>

      <View style={{ gap: 14 }}>
        {RHYTHM_SEGMENTS.map((s, i) => {
          const value = pct[s.key];
          return (
            <View key={s.key}>
              <View style={styles.barHead}>
                <Text style={styles.barLabel}>Jours {s.label}</Text>
                <Text style={[styles.barVal, { color: segColors[i] }]}>{value}%</Text>
              </View>
              <SegmentedBar pct={(value / max) * 100} color={segColors[i]} />
            </View>
          );
        })}
      </View>

      <View style={styles.advFooter}>
        <Feather name="info" size={11} color={colors.muted2} />
        <Text style={styles.statLineMuted}>
          {max > 0 ? `Période la plus dépensière : jours ${RHYTHM_SEGMENTS[topIdx].label}` : "Pas assez de données ce mois-ci."}
        </Text>
      </View>
    </View>
  );
}

const RATE_PERIOD_LABELS: Record<SavingsRatePeriod, string> = { mensuel: "Mois", trimestriel: "Trimestre", semestriel: "Semestre", annuel: "Année" };

function rateTone(colors: ThemeColors, pct: number) {
  if (pct < 0) return colors.red;
  if (pct < 20) return colors.orange;
  return colors.green;
}

const SPARK_W = 280;
const SPARK_H = 36;
const RATE_HISTORY_LIMIT = 4;

function buildSparkline(values: number[]) {
  const n = values.length;
  if (n < 2) return { line: "", last: null as { x: number; y: number } | null };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => ({ x: (i / (n - 1)) * SPARK_W, y: SPARK_H - ((v - min) / range) * SPARK_H }));
  return { line: pts.map((p) => `${p.x},${p.y}`).join(" "), last: pts[pts.length - 1] };
}

function SavingsRateCard({ series, colors, styles }: { series: SavingsRateSeries; colors: ThemeColors; styles: ReturnType<typeof createStyles> }) {
  const [period, setPeriod] = useState<SavingsRatePeriod>("mensuel");
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const points = [...series[period]].reverse();
  const latest = points[0] ?? null;
  const previous = points[1] ?? null;
  const history = historyExpanded ? points.slice(1) : points.slice(1, 1 + RATE_HISTORY_LIMIT);
  const displayTaux = useCountUp(latest?.tauxPct ?? 0);
  const tone = latest ? rateTone(colors, latest.tauxPct) : "#fff";
  const delta = latest && previous ? Math.round((latest.tauxPct - previous.tauxPct) * 10) / 10 : null;
  const spark = buildSparkline(points.slice(0, 8).reverse().map((p) => p.tauxPct));
  const maxHistoryAbs = Math.max(...[latest, ...history].filter((p): p is SavingsRatePoint => p != null).map((p) => Math.abs(p.tauxPct)), 1);

  return (
    <View style={styles.rateHero}>
      <View style={styles.rateHeroTop}>
        <View style={styles.rateHeroIcon}>
          <Feather name="pie-chart" size={15} color={colors.orange} />
        </View>
        <Text style={styles.rateHeroTitle}>Taux d&apos;épargne</Text>
        {delta !== null ? (
          <View style={[styles.rateDeltaBadge, { backgroundColor: delta >= 0 ? "rgba(52,199,89,0.16)" : "rgba(255,69,58,0.16)" }]}>
            <Feather name={delta >= 0 ? "arrow-up-right" : "arrow-down-right"} size={11} color={delta >= 0 ? colors.green : colors.red} />
            <Text style={[styles.rateDeltaText, { color: delta >= 0 ? colors.green : colors.red }]}>
              {delta >= 0 ? "+" : ""}
              {delta} pts
            </Text>
          </View>
        ) : null}
      </View>

      <Text style={[styles.rateHeroValue, { color: tone }]}>{Math.round(displayTaux)}%</Text>
      <Text style={styles.rateHeroLabel}>{latest?.label ?? "—"}</Text>

      {spark.line ? (
        <View style={styles.sparkWrap}>
          <Svg width="100%" height={SPARK_H + 6} viewBox={`0 0 ${SPARK_W} ${SPARK_H + 6}`}>
            <Polyline points={spark.line} fill="none" stroke={tone} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {spark.last ? <Circle cx={spark.last.x} cy={spark.last.y} r={3} fill={tone} /> : null}
          </Svg>
        </View>
      ) : null}

      {latest ? (
        <View style={styles.rateStatsRow}>
          <View style={styles.rateStatChip}>
            <Feather name="download" size={11} color={colors.muted2} />
            <Text style={styles.rateStatText}>
              {fmt(latest.epargneTotale)} {currencySymbol()} épargnés
            </Text>
          </View>
          <View style={styles.rateStatChip}>
            <Feather name="briefcase" size={11} color={colors.muted2} />
            <Text style={styles.rateStatText}>
              {fmt(latest.revenuCumule)} {currencySymbol()} gagnés
            </Text>
          </View>
        </View>
      ) : null}

      <ChipScroller>
        {(Object.keys(RATE_PERIOD_LABELS) as SavingsRatePeriod[]).map((p) => (
          <Chip key={p} label={RATE_PERIOD_LABELS[p]} active={period === p} onPress={() => setPeriod(p)} accent={colors.orange} />
        ))}
      </ChipScroller>

      {points.length > 1 ? (
        <View style={styles.rateList}>
          {history.map((p) => (
            <View key={p.key} style={styles.rateRow}>
              <Text style={styles.rateRowLabel} numberOfLines={1}>
                {p.label}
              </Text>
              <View style={styles.rateRowBarTrack}>
                <View style={[styles.rateRowBarFill, { width: `${Math.max(4, (Math.abs(p.tauxPct) / maxHistoryAbs) * 100)}%`, backgroundColor: rateTone(colors, p.tauxPct) }]} />
              </View>
              <Text style={[styles.rateRowValue, { color: rateTone(colors, p.tauxPct) }]}>{p.tauxPct}%</Text>
            </View>
          ))}
          {points.length - 1 > RATE_HISTORY_LIMIT ? (
            <Tap style={styles.rateShowMoreBtn} onPress={() => setHistoryExpanded((v) => !v)}>
              <Text style={styles.rateShowMoreText}>{historyExpanded ? "Voir moins" : `Voir plus (${points.length - 1 - RATE_HISTORY_LIMIT})`}</Text>
              <Feather name={historyExpanded ? "chevron-up" : "chevron-down"} size={13} color={colors.muted2} />
            </Tap>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function AnalyseScreen() {
  const { logout } = useAuth();
  const router = useRouter();
  const colors = useColors();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [mode, setMode] = useState<"mois" | "annee">("mois");
  const [selectedMonthId, setSelectedMonthId] = useState<string | null>(null);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pilot, setPilot] = useState<PilotResponse | null>(null);
  const [coffres, setCoffres] = useState<CoffresResponse | null>(null);
  const [annual, setAnnual] = useState<AnnualResponse | null>(null);
  const [boursePlan, setBoursePlan] = useState<BoursePlanResponse | null>(null);
  const [savingsRate, setSavingsRate] = useState<SavingsRateSeries | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [pRes, cRes] = await Promise.all([apiFetch("/api/pilot"), apiFetch("/api/coffres")]);
      setPilot(await pRes.json());
      setCoffres(await cRes.json());
      setError(null);
    } catch (e) {
      if (e instanceof UnauthorizedError) return logout();
      setError("Impossible de charger l'analyse.");
    }
    apiFetch("/api/analyse/taux-epargne")
      .then((r) => r.json())
      .then(setSavingsRate)
      .catch(() => {});
  }, [logout]);

  const loadAnnual = useCallback(
    async (y?: number) => {
      try {
        const res = await apiFetch(y != null ? `/api/analyse/annuel?year=${y}` : "/api/analyse/annuel");
        const d: AnnualResponse = await res.json();
        setAnnual(d);
        setYear(d.year);
        setError(null);
      } catch (e) {
        if (e instanceof UnauthorizedError) return logout();
        setError("Impossible de charger l'analyse annuelle.");
      }
    },
    [logout],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (mode === "annee" && !annual) loadAnnual();
  }, [mode, annual, loadAnnual]);

  useEffect(() => {
    if (mode !== "annee" || boursePlan) return;
    apiFetch("/api/bourse/plan")
      .then((res) => res.json())
      .then(setBoursePlan)
      .catch((e) => {
        if (e instanceof UnauthorizedError) logout();
      });
  }, [mode, boursePlan, logout]);

  function selectYear(y: number) {
    setYear(y);
    setAnnual(null);
    loadAnnual(y);
  }

  const fallbackId = (pilot?.months.find((m) => m.isActive) ?? pilot?.months[pilot.months.length - 1])?.id;
  const effectiveMonthId = selectedMonthId ?? fallbackId;
  const active = pilot?.months.find((m) => m.id === effectiveMonthId) ?? pilot?.months[pilot.months.length - 1];
  const displayRevenu = useCountUp(active?.revenu ?? 0);
  const displayDepense = useCountUp(active?.depense ?? 0);
  const displayNet = useCountUp(Math.abs(active?.net ?? 0));

  if (error) {
    return (
      <OverlayScreen title="Analyse">
        <Text style={styles.errorText}>{error}</Text>
      </OverlayScreen>
    );
  }
  if (!pilot || !coffres) {
    return (
      <OverlayScreen title="Analyse">
        <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
      </OverlayScreen>
    );
  }

  const monthsDesc = [...pilot.months].reverse();
  const urgence = coffres.coffres.find((c) => c.nom.toLowerCase().includes("urgence"));
  const bourseCoffre = coffres.coffres.find((c) => c.nom === "Épargne Bourse");

  return (
    <OverlayScreen title="Analyse">
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <View style={styles.segmentedControl}>
            <Tap style={[styles.segmentBtn, mode === "mois" && styles.segmentBtnActive]} onPress={() => setMode("mois")}>
              <Text style={[styles.segmentText, mode === "mois" && styles.segmentTextActive]}>Mois</Text>
            </Tap>
            <Tap style={[styles.segmentBtn, mode === "annee" && styles.segmentBtnActive]} onPress={() => setMode("annee")}>
              <Text style={[styles.segmentText, mode === "annee" && styles.segmentTextActive]}>Bilan annuel</Text>
            </Tap>
          </View>

          {mode === "mois" ? (
            <Tap style={styles.monthPickerTrigger} onPress={() => setMonthPickerOpen(true)}>
              <Feather name="calendar" size={13} color={colors.muted} />
              <Text style={styles.monthPickerTriggerText} numberOfLines={1}>
                {effectiveMonthId === fallbackId ? "Ce mois" : (pilot.months.find((m) => m.id === effectiveMonthId)?.label ?? "Ce mois")}
              </Text>
              <Feather name="chevron-down" size={14} color={colors.muted} />
            </Tap>
          ) : null}
        </View>

        {savingsRate ? <SavingsRateCard series={savingsRate} colors={colors} styles={styles} /> : null}

        {mode === "mois" ? (
          <>
            <Text style={styles.sectionLabel}>Ce mois-ci</Text>
            <View style={styles.kpiGrid}>
              <View style={styles.kpi}>
                <View style={styles.kpiHead}>
                  <Text style={styles.kpiLabel}>Revenus</Text>
                  <View style={[styles.kpiIcon, { backgroundColor: colors.greenBg }]}>
                    <Feather name="arrow-up" size={12} color={colors.green} />
                  </View>
                </View>
                <Text style={[styles.kpiVal, { color: colors.green }]}>{fmt(displayRevenu)}</Text>
              </View>
              <View style={styles.kpi}>
                <View style={styles.kpiHead}>
                  <Text style={styles.kpiLabel}>Dépenses</Text>
                  <View style={[styles.kpiIcon, { backgroundColor: colors.redBg }]}>
                    <Feather name="arrow-down" size={12} color={colors.red} />
                  </View>
                </View>
                <Text style={[styles.kpiVal, { color: colors.red }]}>{fmt(displayDepense)}</Text>
              </View>
              <View style={styles.kpi}>
                <View style={styles.kpiHead}>
                  <Text style={styles.kpiLabel}>Flux net</Text>
                  <View style={[styles.kpiIcon, { backgroundColor: (active?.net ?? 0) >= 0 ? colors.greenBg : colors.redBg }]}>
                    <Feather name="activity" size={12} color={(active?.net ?? 0) >= 0 ? colors.green : colors.red} />
                  </View>
                </View>
                <Text style={[styles.kpiVal, { color: (active?.net ?? 0) >= 0 ? colors.ink : colors.red }]}>
                  {(active?.net ?? 0) >= 0 ? "+" : "−"}
                  {fmt(displayNet)}
                </Text>
              </View>
            </View>

            <View style={styles.row}>
              <View style={styles.fraisCard}>
                <Text style={styles.kpiLabel}>Frais du mois</Text>
                <Text style={[styles.kpiVal, { fontSize: 19, color: colors.red }]}>
                  {fmt(active?.depCategories.find((c) => c.label === "Frais")?.value ?? 0)} {currencySymbol()}
                </Text>
              </View>
              {urgence ? (
                <View style={styles.urgenceCard}>
                  <Text style={styles.kpiLabel}>Fonds d&apos;urgence</Text>
                  <RingProgress pct={urgence.pct} color={colors.orange} size={50} />
                </View>
              ) : null}
            </View>

            {bourseCoffre ? (
              <Tap style={styles.urgenceCard} onPress={() => router.push("/boursePlan")}>
                <Text style={styles.kpiLabel}>Coffre Épargne Bourse</Text>
                <RingProgress pct={bourseCoffre.pct} color={colors.violet} size={50} />
              </Tap>
            ) : null}

            <Text style={styles.sectionLabel}>Répartition</Text>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top dépenses par catégorie</Text>
              <Bars items={active?.depCategories ?? []} color={colors.red} colors={colors} styles={styles} />
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Top revenus par source</Text>
              <Bars items={active?.revCategories ?? []} color={colors.green} colors={colors} styles={styles} />
            </View>

            <Text style={styles.sectionLabel}>Détails</Text>
            {active ? <RhythmCard pct={active.advanced.repartitionPeriodePct} colors={colors} styles={styles} /> : null}
          </>
        ) : !annual ? (
          <ActivityIndicator color={colors.anthracite} style={{ marginTop: 40 }} />
        ) : (
          <AnnualView annual={annual} boursePlan={boursePlan} year={year} onSelectYear={selectYear} onOpenBoursePlan={() => router.push("/boursePlan")} colors={colors} styles={styles} />
        )}
      </ScrollView>

      <Sheet visible={monthPickerOpen} onClose={() => setMonthPickerOpen(false)} title="Choisir un mois">
        {monthsDesc.map((m) => (
          <Tap
            key={m.id}
            style={[styles.monthPickerRow, m.id === effectiveMonthId && styles.monthPickerRowActive]}
            onPress={() => {
              setSelectedMonthId(m.id);
              setMonthPickerOpen(false);
            }}
          >
            <Text style={styles.monthPickerLabel}>{m.label}</Text>
            {m.isActive ? (
              <View style={styles.monthPickerBadge}>
                <Text style={styles.monthPickerBadgeText}>actif</Text>
              </View>
            ) : null}
            {m.id === effectiveMonthId ? <Feather name="check" size={18} color={colors.orange} /> : null}
          </Tap>
        ))}
      </Sheet>
    </OverlayScreen>
  );
}

function AnnualView({
  annual,
  boursePlan,
  year,
  onSelectYear,
  onOpenBoursePlan,
  colors,
  styles,
}: {
  annual: AnnualResponse;
  boursePlan: BoursePlanResponse | null;
  year: number | null;
  onSelectYear: (y: number) => void;
  onOpenBoursePlan: () => void;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}) {
  const maxMonth = Math.max(...annual.months.map((m) => m.epargneFin), 1);
  const displayTotale = useCountUp(annual.epargne.totale);
  const coffreColors = useMemo(() => coffreColorsFor(colors), [colors]);
  const dettesImpayees = boursePlan?.dettes.filter((d) => !d.paid) ?? [];
  const dettesReste = dettesImpayees.reduce((s, d) => s + d.montant, 0);
  const secteursClasses = (boursePlan?.allocationCible.secteurs ?? []).filter((s) => s.valeurActuelle > 0);
  const maxSecteur = Math.max(...secteursClasses.map((s) => s.valeurActuelle), 1);

  return (
    <>
      <Text style={styles.sectionLabel}>Vue d&apos;ensemble</Text>
      {annual.availableYears.length > 1 ? (
        <ChipScroller>
          {annual.availableYears.map((y) => (
            <Chip key={y} label={String(y)} active={year === y} onPress={() => onSelectYear(y)} accent={colors.violet} />
          ))}
        </ChipScroller>
      ) : null}

      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Épargne totale</Text>
        <Text style={styles.heroValue}>
          {fmt(displayTotale)} <Text style={styles.heroUnit}>{currencySymbol()}</Text>
        </Text>
      </View>

      <View style={styles.kpiGrid}>
        <View style={styles.kpi}>
          <View style={styles.kpiHead}>
            <Text style={styles.kpiLabel}>Revenus {annual.year}</Text>
            <View style={[styles.kpiIcon, { backgroundColor: colors.greenBg }]}>
              <Feather name="arrow-up" size={12} color={colors.green} />
            </View>
          </View>
          <Text style={[styles.kpiVal, { color: colors.green }]}>{fmt(annual.totals.revenu)}</Text>
        </View>
        <View style={styles.kpi}>
          <View style={styles.kpiHead}>
            <Text style={styles.kpiLabel}>Dépenses {annual.year}</Text>
            <View style={[styles.kpiIcon, { backgroundColor: colors.redBg }]}>
              <Feather name="arrow-down" size={12} color={colors.red} />
            </View>
          </View>
          <Text style={[styles.kpiVal, { color: colors.red }]}>{fmt(annual.totals.depense)}</Text>
        </View>
        <View style={styles.kpi}>
          <View style={styles.kpiHead}>
            <Text style={styles.kpiLabel}>Mois avec données</Text>
            <View style={[styles.kpiIcon, { backgroundColor: colors.fillSoft }]}>
              <Feather name="calendar" size={12} color={colors.muted} />
            </View>
          </View>
          <Text style={styles.kpiVal}>{annual.monthsWithData} / 12</Text>
        </View>
      </View>

      {annual.bestMonth || annual.worstMonth ? (
        <View style={styles.row}>
          {annual.bestMonth ? (
            <View style={styles.miniCard}>
              <Text style={styles.kpiLabel}>Meilleur mois (flux)</Text>
              <Text style={[styles.kpiVal, { fontSize: 15, color: annual.bestMonth.net >= 0 ? colors.green : colors.red }]}>
                {annual.bestMonth.net >= 0 ? "+" : "−"}
                {fmt(Math.abs(annual.bestMonth.net))} {currencySymbol()}
              </Text>
              <Text style={styles.miniCardSub}>{annual.bestMonth.label}</Text>
            </View>
          ) : null}
          {annual.worstMonth ? (
            <View style={styles.miniCard}>
              <Text style={styles.kpiLabel}>Mois le plus difficile</Text>
              <Text style={[styles.kpiVal, { fontSize: 15, color: annual.worstMonth.net >= 0 ? colors.green : colors.red }]}>
                {annual.worstMonth.net >= 0 ? "+" : "−"}
                {fmt(Math.abs(annual.worstMonth.net))} {currencySymbol()}
              </Text>
              <Text style={styles.miniCardSub}>{annual.worstMonth.label}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>Épargne dans le temps</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Épargne totale · Janvier → Décembre</Text>
        <View style={styles.yearRow}>
          {annual.months.map((m) => {
            const barColor = !m.hasData ? colors.lineSoft : colors.blue;
            return (
              <View key={m.mm} style={styles.yearCol}>
                <View style={[styles.yearBar, { height: m.hasData ? Math.max((m.epargneFin / maxMonth) * 90, 6) : 4, backgroundColor: barColor }]} />
                <Text style={styles.yearLabel}>{MOIS_ABBR[m.mm]}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <Text style={styles.sectionLabel}>Détails</Text>
      <RhythmCard pct={annual.advanced.repartitionPeriodePct} colors={colors} styles={styles} />

      <Text style={styles.sectionLabel}>Répartition annuelle</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Dépenses par catégorie · cumul {annual.year}</Text>
        <AnnualBars items={annual.depCategories} color={colors.red} colors={colors} styles={styles} />
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Revenus par source · cumul {annual.year}</Text>
        <AnnualBars items={annual.revCategories} color={colors.green} colors={colors} styles={styles} />
      </View>

      <Text style={styles.sectionLabel}>Bourse</Text>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Bourse (BRVM) · {annual.year}</Text>
        <View style={styles.kpiGrid}>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Investi cette année</Text>
            <Text style={[styles.kpiVal, { color: colors.violet }]}>{fmt(annual.bourse.achatsAnnee)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Vendu cette année</Text>
            <Text style={styles.kpiVal}>{fmt(annual.bourse.ventesAnnee)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Dividendes reçus</Text>
            <Text style={[styles.kpiVal, { color: colors.green }]}>{fmt(annual.bourse.dividendesAnnee)}</Text>
          </View>
          <View style={styles.kpi}>
            <Text style={styles.kpiLabel}>Plus-value latente</Text>
            <Text style={[styles.kpiVal, { color: annual.bourse.plusValueLatente >= 0 ? colors.green : colors.red }]}>
              {annual.bourse.plusValueLatente >= 0 ? "+" : "−"}
              {annual.bourse.plusValuePct.toFixed(1)}%
            </Text>
          </View>
        </View>
        <View style={styles.divBourse}>
          <Text style={styles.kpiLabel}>Portefeuille aujourd&apos;hui</Text>
          <Text style={styles.kpiVal}>
            {fmt(annual.bourse.valorisationActuelle)} {currencySymbol()}{" "}
            <Text style={styles.miniCardSub}>
              · investi {fmt(annual.bourse.investiActuel)} {currencySymbol()}
            </Text>
          </Text>
        </View>
      </View>

      {boursePlan && boursePlan.summary.annee === annual.year ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Plan Bourse · {annual.year}</Text>
          <View style={styles.kpiGrid}>
            <View style={styles.kpi}>
              <Text style={styles.kpiLabel}>Écart vs scénario central</Text>
              <Text style={[styles.kpiVal, { fontSize: 15, color: boursePlan.summary.ecartVsCentral >= 0 ? colors.green : colors.red }]}>
                {boursePlan.summary.ecartVsCentral >= 0 ? "+" : "−"}
                {fmt(Math.abs(boursePlan.summary.ecartVsCentral))}
              </Text>
            </View>
            <View style={styles.kpi}>
              <Text style={styles.kpiLabel}>Versement cible</Text>
              <Text style={styles.kpiVal}>{fmt(boursePlan.summary.versementCible)}/mois</Text>
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.urgenceCard}>
              <Text style={styles.kpiLabel}>Coffre Épargne Bourse</Text>
              <RingProgress pct={(boursePlan.summary.epargneCoffre / (boursePlan.summary.versementCible * 3)) * 100} color={colors.violet} size={50} />
            </View>
            {dettesImpayees.length > 0 ? (
              <View style={styles.miniCard}>
                <Text style={styles.kpiLabel}>Retard de plan</Text>
                <Text style={[styles.kpiVal, { fontSize: 15, color: colors.red }]}>{fmt(dettesReste)}</Text>
                <Text style={styles.miniCardSub}>
                  {dettesImpayees.length} mois impayé{dettesImpayees.length > 1 ? "s" : ""}
                </Text>
              </View>
            ) : null}
          </View>

          {secteursClasses.length > 0 ? (
            <View style={styles.divBourse}>
              <Text style={[styles.kpiLabel, { marginBottom: 10 }]}>Répartition par secteur</Text>
              <View style={{ gap: 10 }}>
                {secteursClasses.map((s, i) => (
                  <View key={s.secteur}>
                    <View style={styles.barHead}>
                      <Text style={styles.barLabel} numberOfLines={1}>
                        {s.secteur}
                      </Text>
                      <Text style={styles.barVal}>{fmt(s.valeurActuelle)}</Text>
                    </View>
                    <SegmentedBar pct={(s.valeurActuelle / maxSecteur) * 100} color={coffreColors[i % coffreColors.length]} />
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <Tap style={styles.linkRow} onPress={onOpenBoursePlan}>
            <Text style={styles.linkRowText}>Voir le Plan Bourse complet</Text>
            <Feather name="chevron-right" size={16} color={colors.violet} />
          </Tap>
        </View>
      ) : null}
    </>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    errorText: { fontFamily: fonts.sans, color: colors.ink, padding: 20 },
    content: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
    topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    segmentedControl: { flexDirection: "row", alignSelf: "flex-start", backgroundColor: colors.fillSoft, borderRadius: 14, padding: 3, gap: 3 },
    segmentBtn: { alignItems: "center", justifyContent: "center", paddingVertical: 9, paddingHorizontal: 13, borderRadius: 11 },
    segmentBtnActive: { backgroundColor: colors.paper, shadowColor: "#000", shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
    segmentText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.muted },
    segmentTextActive: { color: colors.ink },
    monthPickerTrigger: { flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft },
    monthPickerTriggerText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.ink },
    monthPickerRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 13, paddingHorizontal: 4, borderRadius: 12 },
    monthPickerRowActive: { backgroundColor: colors.fillSoft },
    monthPickerLabel: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 15, color: colors.ink },
    monthPickerBadge: { backgroundColor: colors.orangeBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
    monthPickerBadgeText: { fontFamily: fonts.sansSemiBold, fontSize: 10.5, color: colors.orange },
    kpiGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    kpi: { flexBasis: "48%", flexGrow: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 14 },
    kpiHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 6 },
    kpiIcon: { width: 22, height: 22, borderRadius: 7, alignItems: "center", justifyContent: "center" },
    kpiLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
    kpiVal: { fontFamily: fonts.monoBold, fontSize: 19, color: colors.ink },
    row: { flexDirection: "row", gap: 10 },
    fraisCard: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 14 },
    urgenceCard: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    card: { backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 18, padding: 16 },
    cardTitle: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.ink, marginBottom: 14 },
    cardSub: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2, marginBottom: 12, lineHeight: 17 },
    sectionLabel: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, letterSpacing: 0.6, textTransform: "uppercase", color: colors.muted2, marginTop: 2, marginBottom: -2 },
    rateHero: { backgroundColor: colors.anthracite, borderRadius: 20, padding: 18 },
    rateHeroTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    rateHeroIcon: { width: 26, height: 26, borderRadius: 9, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
    rateHeroTitle: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13, color: "#fff" },
    rateDeltaBadge: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
    rateDeltaText: { fontFamily: fonts.sansSemiBold, fontSize: 11.5 },
    rateHeroValue: { fontFamily: fonts.monoBold, fontSize: 40, marginTop: 12, letterSpacing: -0.8 },
    rateHeroLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2, marginTop: 2 },
    sparkWrap: { marginTop: 14 },
    rateStatsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
    rateStatChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.08)", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
    rateStatText: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2 },
    rateList: { gap: 2, marginTop: 14, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.1)" },
    rateRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
    rateRowLabel: { width: 64, fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
    rateRowBarTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
    rateRowBarFill: { height: "100%", borderRadius: 3 },
    rateRowValue: { width: 44, textAlign: "right", fontFamily: fonts.monoBold, fontSize: 12.5 },
    rateShowMoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 6, paddingTop: 10 },
    rateShowMoreText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.muted2 },
    emptyWrap: { alignItems: "center", gap: 8, paddingVertical: 6 },
    empty: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted },
    barHead: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
    barLabel: { flex: 1, minWidth: 0, marginRight: 8, fontFamily: fonts.sans, fontSize: 13, color: colors.ink },
    barVal: { fontFamily: fonts.monoBold, fontSize: 13, color: colors.ink },
    barPct: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2 },
    showMoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingTop: 12, marginTop: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.lineSoft },
    showMoreText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.muted },
    hero: { backgroundColor: colors.anthracite, borderRadius: 20, padding: 18 },
    heroLabel: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted2 },
    heroValue: { fontFamily: fonts.monoBold, fontSize: 26, color: "#fff", marginTop: 2, marginBottom: 4, letterSpacing: -0.5 },
    heroUnit: { fontFamily: fonts.sans, fontSize: 14, color: colors.muted2 },
    miniCard: { flex: 1, backgroundColor: colors.paper, borderWidth: 1, borderColor: colors.lineSoft, borderRadius: 16, padding: 14 },
    miniCardSub: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted2, marginTop: 2 },
    statLineMuted: { fontFamily: fonts.sans, fontSize: 11.5, color: colors.muted2 },
    advHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 14 },
    advFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.lineSoft },
    yearRow: { flexDirection: "row", alignItems: "flex-end", gap: 4, height: 110 },
    yearCol: { flex: 1, alignItems: "center", gap: 5, justifyContent: "flex-end" },
    yearBar: { width: "100%", borderRadius: 5 },
    yearLabel: { fontFamily: fonts.sans, fontSize: 9.5, color: colors.muted2 },
    divBourse: { marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.lineSoft },
    linkRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 14, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.lineSoft },
    linkRowText: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.violet },
  });
}
