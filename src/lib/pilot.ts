import "server-only";
import type { SeedData } from "./seed";
import { computeBourse } from "./bourse";
import { balanceOpsForMonth, bucketKey, defaultCycles, parseState, resolveCycleContext, resolvedOpsForMonth, round, type Bucket, type Compte, type CycleMonth, type Cycles, type Operation } from "./cycle";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Suivi mensuel — voir renderPilot()/monthTotals() dans public/app.js pour l'équivalent client. */

function categoriesFrom(ops: Operation[], type: "dépense" | "revenu"): { label: string; value: number }[] {
  const m: Record<string, number> = {};
  ops
    .filter((o) => o.type === type)
    .forEach((o) => {
      const l = type === "revenu" ? o.cat || o.lib || "Divers" : o.cat || "Divers";
      m[l] = (m[l] || 0) + Math.abs(o.montant);
    });
  return Object.entries(m)
    .map(([label, value]) => ({ label, value: round(value) }))
    .sort((a, b) => b.value - a.value);
}

function dayOfMonth(date?: string): number | null {
  const m = (date || "").match(/(\d+)\//);
  return m ? Number(m[1]) : null;
}

const MICRO_SEUIL = 2000;
const GROS_SEUIL = 20000;

export type AdvancedStats = {
  nbDepenses: number;
  ticketMoyen: number;
  ticketMedian: number;
  plusGrosseDepense: { lib: string; cat?: string; montant: number } | null;
  /** Part des 3 catégories les plus lourdes dans le total dépensé — mesure la concentration du budget. */
  concentrationTop3Pct: number;
  /** Dépenses < 2000 FCFA (quotidien : transport, nourriture...) — nombre et part du VOLUME (pas du nombre de tx). */
  microPct: number;
  microCount: number;
  /** Dépenses >= 20 000 FCFA (loyer, prêt, aide famille...) — nombre et part du volume. */
  grosPct: number;
  grosCount: number;
  /** Répartition du volume dépensé selon le jour du mois — montre si le budget part surtout en début de mois. */
  repartitionPeriodePct: { debut: number; milieu: number; fin: number };
  /** Frais de transfert/transaction en % du volume dépensé — coût "bancaire" pur. */
  fraisPct: number;
  compteLePlusUtilise: { nom: string; montant: number } | null;
  /** Nombre de jours distincts avec au moins une dépense saisie — régularité du suivi. */
  joursActifs: number;
  depensesParJourActif: number;
};

/**
 * Statistiques avancées calculées transaction par transaction sur un ensemble de dépenses (un
 * mois, ou l'ensemble d'une année) : concentration du budget, structure Pareto micro/gros, rythme
 * temporel dans le mois, coût des transferts, compte le plus sollicité. Complète les
 * revenu/dépense/catégories déjà calculés par ailleurs — jamais un doublon, un niveau de détail en plus.
 */
export function computeAdvancedStats(depOps: Operation[]): AdvancedStats {
  const n = depOps.length;
  const montants = depOps.map((o) => round(Math.abs(o.montant)));
  const total = montants.reduce((s, v) => s + v, 0);
  const sorted = [...montants].sort((a, b) => a - b);
  const ticketMedian = n ? (n % 2 ? sorted[(n - 1) / 2] : round((sorted[n / 2 - 1] + sorted[n / 2]) / 2)) : 0;

  const catTotals: Record<string, number> = {};
  depOps.forEach((o) => {
    const c = o.cat || "Divers";
    catTotals[c] = (catTotals[c] || 0) + Math.abs(o.montant);
  });
  const top3Sum = Object.values(catTotals)
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((s, v) => s + v, 0);

  const micro = depOps.filter((o) => Math.abs(o.montant) < MICRO_SEUIL);
  const gros = depOps.filter((o) => Math.abs(o.montant) >= GROS_SEUIL);
  const microTotal = micro.reduce((s, o) => s + Math.abs(o.montant), 0);
  const grosTotal = gros.reduce((s, o) => s + Math.abs(o.montant), 0);

  let debut = 0,
    milieu = 0,
    fin = 0;
  depOps.forEach((o) => {
    const d = dayOfMonth(o.date);
    if (d == null) return;
    const a = Math.abs(o.montant);
    if (d <= 10) debut += a;
    else if (d <= 20) milieu += a;
    else fin += a;
  });

  const frais = depOps.filter((o) => o.cat === "Frais" || o.cat === "Frais de transfert");
  const fraisTotal = frais.reduce((s, o) => s + Math.abs(o.montant), 0);

  const compteTotals: Record<string, number> = {};
  depOps.forEach((o) => {
    compteTotals[o.compte] = (compteTotals[o.compte] || 0) + Math.abs(o.montant);
  });
  const compteEntries = Object.entries(compteTotals).sort((a, b) => b[1] - a[1]);
  const compteLePlusUtilise = compteEntries.length ? { nom: compteEntries[0][0], montant: round(compteEntries[0][1]) } : null;

  const joursActifs = new Set(depOps.map((o) => o.date)).size;
  const plusGrosse = [...depOps].sort((a, b) => Math.abs(b.montant) - Math.abs(a.montant))[0];

  return {
    nbDepenses: n,
    ticketMoyen: n ? round(total / n) : 0,
    ticketMedian,
    plusGrosseDepense: plusGrosse ? { lib: plusGrosse.lib || "", cat: plusGrosse.cat, montant: round(Math.abs(plusGrosse.montant)) } : null,
    concentrationTop3Pct: total > 0 ? Math.round((top3Sum / total) * 1000) / 10 : 0,
    microPct: total > 0 ? Math.round((microTotal / total) * 1000) / 10 : 0,
    microCount: micro.length,
    grosPct: total > 0 ? Math.round((grosTotal / total) * 1000) / 10 : 0,
    grosCount: gros.length,
    repartitionPeriodePct: {
      debut: total > 0 ? Math.round((debut / total) * 1000) / 10 : 0,
      milieu: total > 0 ? Math.round((milieu / total) * 1000) / 10 : 0,
      fin: total > 0 ? Math.round((fin / total) * 1000) / 10 : 0,
    },
    fraisPct: total > 0 ? Math.round((fraisTotal / total) * 1000) / 10 : 0,
    compteLePlusUtilise,
    joursActifs,
    depensesParJourActif: joursActifs > 0 ? Math.round((n / joursActifs) * 10) / 10 : 0,
  };
}

export type SavingsMovement = { compte: string; montant: number };

export type PilotMonth = {
  id: string;
  label: string;
  isActive: boolean;
  revenu: number;
  depense: number;
  net: number;
  tauxPct: number;
  depCategories: { label: string; value: number }[];
  revCategories: { label: string; value: number }[];
  epargneMois: number;
  epargneMouvements: SavingsMovement[];
  /** Taux d'épargne RÉEL du mois = argent effectivement déplacé vers un compte épargne/bloqué
   * (epargneMois) rapporté aux revenus — contrairement à `tauxPct` (net/revenu), qui mesure un
   * flux de trésorerie théorique et peut rester positif même si aucun argent n'a été mis de côté. */
  epargneReelTauxPct: number;
  advanced: AdvancedStats;
};

export type PilotResponse = {
  months: PilotMonth[];
  totals: { revenu: number; depense: number; net: number; epargne: number };
};

/** Mouvements nets par compte épargne/bloqué entre deux relevés — pour tracer d'où vient l'épargne du mois. */
function savingsMovements(baseAccounts: Compte[], endingAccounts: Compte[]): SavingsMovement[] {
  const baseMap = new Map(baseAccounts.map((c) => [c.nom, c.solde]));
  return endingAccounts
    .filter((c) => c.type === "épargne" || c.type === "bloqué")
    .map((c) => ({ compte: c.nom, montant: round(c.solde - (baseMap.get(c.nom) ?? 0)) }))
    .filter((m) => m.montant !== 0)
    .sort((a, b) => Math.abs(b.montant) - Math.abs(a.montant));
}

export function computePilot(seed: SeedData, state: Record<string, unknown>): PilotResponse {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const sorted = [...cycles.months].sort((a, b) => (a.id < b.id ? -1 : 1));

  const months: PilotMonth[] = sorted.map((meta) => {
    const ops = resolvedOpsForMonth(seed, state, meta);
    const depense = ops.filter((o) => o.type === "dépense").reduce((s, o) => s + Math.abs(o.montant), 0);
    const revenu = ops.filter((o) => o.type === "revenu" || o.type === "dividende").reduce((s, o) => s + Math.abs(o.montant), 0);
    const net = revenu - depense;

    const baseAccounts = accountsSnapshotForMonth(seed, cycles, meta);
    // Pour le delta de solde (épargne), on ne rejoue QUE ce qui n'est pas déjà reflété dans
    // baseAccounts (newOps + correctifs d'archive) — jamais l'archive/seed elle-même, déjà
    // incluse dans le solde d'ouverture. Voir balanceOpsForMonth().
    const endingAccounts = applyOpsDeltas(baseAccounts, balanceOpsForMonth(seed, state, meta));
    const epargneMois = round(savingsTotal(endingAccounts) - savingsTotal(baseAccounts));
    const epargneMouvements = savingsMovements(baseAccounts, endingAccounts);

    return {
      id: meta.id,
      label: meta.label,
      isActive: meta.id === cycles.activeId,
      revenu: round(revenu),
      depense: round(depense),
      net: round(net),
      tauxPct: revenu > 0 ? Math.round((net / revenu) * 1000) / 10 : 0,
      depCategories: categoriesFrom(ops, "dépense"),
      revCategories: categoriesFrom(ops, "revenu"),
      epargneMois,
      epargneMouvements,
      epargneReelTauxPct: revenu > 0 ? Math.round((epargneMois / revenu) * 1000) / 10 : 0,
      advanced: computeAdvancedStats(ops.filter((o) => o.type === "dépense")),
    };
  });

  const totals = months.reduce(
    (acc, m) => ({ revenu: acc.revenu + m.revenu, depense: acc.depense + m.depense, net: acc.net + m.net, epargne: acc.epargne + m.epargneMois }),
    { revenu: 0, depense: 0, net: 0, epargne: 0 },
  );

  return { months, totals };
}

export type AnnualMonth = {
  mm: string;
  monthName: string;
  label: string;
  hasData: boolean;
  revenu: number;
  depense: number;
  net: number;
  tauxPct: number;
  epargneFin: number;
  /** Croissance de l'épargne SUR CE MOIS (epargneFin − solde d'ouverture du mois) — voir epargneMois dans computePilot(). */
  epargneCroissance: number;
  /** Taux d'épargne RÉEL du mois (epargneCroissance / revenu) — voir epargneReelTauxPct dans PilotMonth. */
  tauxReelPct: number;
};

export type AnnualCategory = { label: string; value: number; pct: number };

export type AnnualResponse = {
  year: number;
  availableYears: number[];
  months: AnnualMonth[];
  totals: { revenu: number; depense: number; net: number; tauxPct: number };
  epargne: { totale: number; debutAnnee: number; croissance: number; tauxPct: number };
  bourse: { achatsAnnee: number; ventesAnnee: number; dividendesAnnee: number; valorisationActuelle: number; investiActuel: number; plusValueLatente: number; plusValuePct: number };
  depCategories: AnnualCategory[];
  revCategories: AnnualCategory[];
  bestMonth: AnnualMonth | null;
  worstMonth: AnnualMonth | null;
  monthsWithData: number;
  advanced: AdvancedStats;
};

function toAnnualCategories(totals: Record<string, number>): AnnualCategory[] {
  const total = Object.values(totals).reduce((s, v) => s + v, 0);
  return Object.entries(totals)
    .map(([label, value]) => ({ label, value: round(value), pct: total > 0 ? Math.round((value / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Comptes « épargne » d'un mois donné (avant application des opérations du
 * mois) : ceux du mois (opening/seed) + les comptes personnalisés globaux
 * (cycles.customComptes), dédupliqués par nom — même règle que
 * baseComptes() dans cycle.ts, mais pour un mois arbitraire (pas forcément
 * le cycle actif), nécessaire pour reconstituer l'épargne mois par mois.
 */
function accountsSnapshotForMonth(seed: SeedData, cycles: Cycles, meta: CycleMonth): Compte[] {
  const monthComptes = (meta.seed ? seed.comptes : (meta.opening?.comptes ?? [])).filter((c) => c.type !== "placement").map((c) => ({ ...c }));
  const custom = (cycles.customComptes ?? []).map((c) => ({ ...c }));
  const map = new Map<string, Compte>();
  custom.concat(monthComptes).forEach((c) => map.set(c.nom, c));
  return Array.from(map.values());
}

/** Applique les opérations d'un mois aux soldes de comptes — mêmes règles que liveComptes() dans cycle.ts. */
function applyOpsDeltas(comptes: Compte[], ops: Operation[]): Compte[] {
  const map: Record<string, Compte> = {};
  comptes.forEach((c) => (map[c.nom] = { ...c }));
  ops.forEach((o) => {
    const a = Math.abs(o.montant);
    if (o.type === "dépense" || o.type === "achat_titre") {
      if (map[o.compte]) map[o.compte].solde -= a;
    } else if (o.type === "revenu" || o.type === "dividende" || o.type === "vente_titre") {
      if (map[o.compte]) map[o.compte].solde += a;
    } else if (o.type === "virement") {
      if (map[o.compte]) map[o.compte].solde -= a;
      if (o.compteDest && map[o.compteDest]) map[o.compteDest].solde += a;
    }
  });
  return Object.values(map);
}

/** Épargne = comptes de type "épargne" (coffres) ou "bloqué" — jamais "disponible" (comptes courants) ni "placement" (BRVM). */
function savingsTotal(comptes: Compte[]): number {
  return comptes.filter((c) => c.type === "épargne" || c.type === "bloqué").reduce((s, c) => s + c.solde, 0);
}

/** Cumul annuel Janvier→Décembre — un mois du plan par cycle existant, sinon vide (pas encore atteint). */
export function computeAnnualAnalysis(seed: SeedData, state: Record<string, unknown>, year: number): AnnualResponse {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const availableYears = Array.from(new Set(cycles.months.map((m) => m.year))).sort((a, b) => a - b);

  const depCatTotals: Record<string, number> = {};
  const revCatTotals: Record<string, number> = {};
  let totalRevenu = 0;
  let totalDepense = 0;
  let epargneDebutAnnee: number | null = null;
  let epargneTotale = 0;
  let achatsAnnee = 0;
  let ventesAnnee = 0;
  let dividendesAnnee = 0;
  const allDepOpsAnnee: Operation[] = [];

  const months: AnnualMonth[] = MONTHS.map((monthName, i) => {
    const mm = String(i + 1).padStart(2, "0");
    const meta = cycles.months.find((m) => m.year === year && m.mm === mm);
    if (!meta) {
      return {
        mm,
        monthName,
        label: `${cap(monthName)} ${year}`,
        hasData: false,
        revenu: 0,
        depense: 0,
        net: 0,
        tauxPct: 0,
        epargneFin: 0,
        epargneCroissance: 0,
        tauxReelPct: 0,
      };
    }
    const ops = resolvedOpsForMonth(seed, state, meta);
    const depense = round(ops.filter((o) => o.type === "dépense").reduce((s, o) => s + Math.abs(o.montant), 0));
    const revenu = round(ops.filter((o) => o.type === "revenu" || o.type === "dividende").reduce((s, o) => s + Math.abs(o.montant), 0));
    const net = revenu - depense;
    allDepOpsAnnee.push(...ops.filter((o) => o.type === "dépense"));
    categoriesFrom(ops, "dépense").forEach((c) => {
      depCatTotals[c.label] = (depCatTotals[c.label] || 0) + c.value;
    });
    categoriesFrom(ops, "revenu").forEach((c) => {
      revCatTotals[c.label] = (revCatTotals[c.label] || 0) + c.value;
    });
    totalRevenu += revenu;
    totalDepense += depense;

    ops.forEach((o) => {
      if (o.type === "achat_titre") achatsAnnee += Math.abs(o.montant);
      else if (o.type === "vente_titre") ventesAnnee += Math.abs(o.montant);
      else if (o.type === "dividende") dividendesAnnee += Math.abs(o.montant);
    });

    const baseAccounts = accountsSnapshotForMonth(seed, cycles, meta);
    const baseEpargne = savingsTotal(baseAccounts);
    if (epargneDebutAnnee == null) epargneDebutAnnee = round(baseEpargne);
    // Comme dans computePilot() : le delta de solde ne rejoue que newOps + correctifs d'archive,
    // jamais l'archive/seed elle-même (déjà incluse dans baseAccounts). Voir balanceOpsForMonth().
    const epargneFin = round(savingsTotal(applyOpsDeltas(baseAccounts, balanceOpsForMonth(seed, state, meta))));
    const epargneCroissance = round(epargneFin - baseEpargne);
    epargneTotale = epargneFin;

    return {
      mm,
      monthName,
      label: meta.label,
      hasData: true,
      revenu,
      depense,
      net,
      tauxPct: revenu > 0 ? Math.round((net / revenu) * 1000) / 10 : 0,
      epargneFin,
      epargneCroissance,
      tauxReelPct: revenu > 0 ? Math.round((epargneCroissance / revenu) * 1000) / 10 : 0,
    };
  });

  const totalNet = totalRevenu - totalDepense;
  const withData = months.filter((m) => m.hasData);
  const bestMonth = withData.length ? withData.reduce((a, b) => (b.net > a.net ? b : a)) : null;
  const worstMonth = withData.length ? withData.reduce((a, b) => (b.net < a.net ? b : a)) : null;

  return {
    year,
    availableYears,
    months,
    totals: {
      revenu: round(totalRevenu),
      depense: round(totalDepense),
      net: round(totalNet),
      tauxPct: totalRevenu > 0 ? Math.round((totalNet / totalRevenu) * 1000) / 10 : 0,
    },
    epargne: {
      totale: round(epargneTotale),
      debutAnnee: round(epargneDebutAnnee ?? 0),
      croissance: round(epargneTotale - (epargneDebutAnnee ?? 0)),
      // Croissance de l'épargne PENDANT l'année rapportée aux revenus DE l'année — pas le solde total
      // accumulé (qui inclut des années précédentes et peut dépasser 100% des revenus annuels sans
      // rien dire du taux d'épargne réel de l'année en cours).
      tauxPct: totalRevenu > 0 ? Math.round(((epargneTotale - (epargneDebutAnnee ?? 0)) / totalRevenu) * 1000) / 10 : 0,
    },
    bourse: (() => {
      const b = computeBourse(seed, state);
      return {
        achatsAnnee: round(achatsAnnee),
        ventesAnnee: round(ventesAnnee),
        dividendesAnnee: round(dividendesAnnee),
        valorisationActuelle: b.valorisation,
        investiActuel: b.investi,
        plusValueLatente: b.plusValue,
        plusValuePct: b.plusValuePct,
      };
    })(),
    depCategories: toAnnualCategories(depCatTotals),
    revCategories: toAnnualCategories(revCatTotals),
    bestMonth,
    worstMonth,
    monthsWithData: withData.length,
    advanced: computeAdvancedStats(allDepOpsAnnee),
  };
}

export type SavingsRatePoint = { key: string; label: string; revenuCumule: number; epargneTotale: number; tauxPct: number };
export type SavingsRateSeries = {
  mensuel: SavingsRatePoint[];
  trimestriel: SavingsRatePoint[];
  semestriel: SavingsRatePoint[];
  annuel: SavingsRatePoint[];
};

type MonthPoint = { id: string; label: string; year: number; mm: string; revenuCumule: number; epargneTotale: number; tauxPct: number };

/**
 * Taux d'épargne CUMULATIF, mois par mois depuis le tout premier mois suivi : quelle part de
 * TOUT ce que l'utilisateur a jamais gagné se retrouve, à date, dans ses comptes épargne/bloqué.
 * Différent de epargneReelTauxPct (PilotMonth) et epargne.tauxPct (AnnualResponse), qui mesurent
 * eux une CROISSANCE sur une période donnée — celui-ci est un ratio stock/flux cumulé, pas un taux
 * de variation. epargneTotale répond ici à "quelle part de mes soldes actuels de comptes est de
 * l'épargne", cumulée exactement comme accountsSnapshotForMonth()/balanceOpsForMonth() partout
 * ailleurs (voir reconcileOpeningBalances()) — jamais de double comptage de l'archive/seed.
 */
function buildMonthlyPoints(seed: SeedData, state: Record<string, unknown>): MonthPoint[] {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const sorted = [...cycles.months].sort((a, b) => (a.id < b.id ? -1 : 1));

  let revenuCumule = 0;
  return sorted.map((meta) => {
    const ops = resolvedOpsForMonth(seed, state, meta);
    const revenu = ops.filter((o) => o.type === "revenu" || o.type === "dividende").reduce((s, o) => s + Math.abs(o.montant), 0);
    revenuCumule += revenu;

    const baseAccounts = accountsSnapshotForMonth(seed, cycles, meta);
    const epargneTotale = round(savingsTotal(applyOpsDeltas(baseAccounts, balanceOpsForMonth(seed, state, meta))));

    return {
      id: meta.id,
      label: meta.label,
      year: meta.year,
      mm: meta.mm,
      revenuCumule: round(revenuCumule),
      epargneTotale,
      tauxPct: revenuCumule > 0 ? Math.round((epargneTotale / revenuCumule) * 1000) / 10 : 0,
    };
  });
}

/** Regroupe les points mensuels par clé de période, en gardant le DERNIER mois de chaque groupe (déjà cumulatif, donc représentatif de toute la période écoulée jusque-là). */
function groupMonthlyPoints(points: MonthPoint[], keyFn: (p: MonthPoint) => string, labelFn: (p: MonthPoint) => string): SavingsRatePoint[] {
  const map = new Map<string, MonthPoint>();
  points.forEach((p) => map.set(keyFn(p), p));
  return Array.from(map.entries()).map(([key, p]) => ({ key, label: labelFn(p), revenuCumule: p.revenuCumule, epargneTotale: p.epargneTotale, tauxPct: p.tauxPct }));
}

export function computeSavingsRateSeries(seed: SeedData, state: Record<string, unknown>): SavingsRateSeries {
  const points = buildMonthlyPoints(seed, state);
  const trimestreOf = (p: MonthPoint) => Math.floor((Number(p.mm) - 1) / 3) + 1;
  const semestreOf = (p: MonthPoint) => (Number(p.mm) <= 6 ? 1 : 2);

  return {
    mensuel: points.map((p) => ({ key: p.id, label: p.label, revenuCumule: p.revenuCumule, epargneTotale: p.epargneTotale, tauxPct: p.tauxPct })),
    trimestriel: groupMonthlyPoints(
      points,
      (p) => `${p.year}-T${trimestreOf(p)}`,
      (p) => `T${trimestreOf(p)} ${p.year}`,
    ),
    semestriel: groupMonthlyPoints(
      points,
      (p) => `${p.year}-S${semestreOf(p)}`,
      (p) => `S${semestreOf(p)} ${p.year}`,
    ),
    annuel: groupMonthlyPoints(
      points,
      (p) => `${p.year}`,
      (p) => `${p.year}`,
    ),
  };
}

export type ReconcileResult = { ok: true; changedMonths: string[]; cycles: Cycles };

/**
 * Recalcule le solde d'ouverture (comptes + épargne des coffres) de chaque mois, en chaînant
 * balanceOpsForMonth() de proche en proche depuis le premier mois suivi jusqu'au mois actif inclus
 * — corrige toute dérive entre le solde reporté d'un mois et ce qu'il DEVRAIT être si une opération
 * d'un mois antérieur déjà clos a été ajoutée/modifiée/supprimée après que le mois suivant avait
 * déjà été baké (le solde reporté n'est alors jamais remis à jour automatiquement par défaut).
 * Idempotent : ne réécrit que ce qui a effectivement dérivé, sans effet si tout est déjà cohérent —
 * peut donc être relancé à tout moment sans risque, y compris en routine.
 */
export function reconcileOpeningBalances(seed: SeedData, state: Record<string, unknown>): ReconcileResult {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const sorted = [...cycles.months].sort((a, b) => (a.id < b.id ? -1 : 1));
  const activeIdx = sorted.findIndex((m) => m.id === cycles.activeId);
  if (activeIdx <= 0) return { ok: true, changedMonths: [], cycles };

  const changedMonths: string[] = [];
  const updatedMonths = sorted.map((m) => ({
    ...m,
    opening: m.opening ? { comptes: [...(m.opening.comptes ?? [])], coffres: [...(m.opening.coffres ?? [])] } : m.opening,
  }));

  for (let i = 0; i < activeIdx; i++) {
    const meta = updatedMonths[i];
    const next = updatedMonths[i + 1];
    if (!next?.opening) continue;

    const baseAccounts = accountsSnapshotForMonth(seed, cycles, meta);
    const endingAccounts = applyOpsDeltas(baseAccounts, balanceOpsForMonth(seed, state, meta));
    const endingByName = new Map(endingAccounts.filter((c) => c.type !== "placement").map((c) => [c.nom, round(c.solde)]));

    let touched = false;
    const nextComptes = (next.opening.comptes ?? []).map((c) => {
      const correct = endingByName.get(c.nom);
      if (correct != null && correct !== c.solde) {
        touched = true;
        return { ...c, solde: correct };
      }
      return c;
    });
    const nextCoffres = (next.opening.coffres ?? []).map((c) => {
      const correct = endingByName.get(c.nom);
      if (correct != null && correct !== c.epargne) {
        touched = true;
        return { ...c, epargne: correct };
      }
      return c;
    });

    if (touched) {
      updatedMonths[i + 1] = { ...next, opening: { comptes: nextComptes, coffres: nextCoffres } };
      changedMonths.push(next.id);
    }
  }

  if (!changedMonths.length) return { ok: true, changedMonths: [], cycles };
  return { ok: true, changedMonths, cycles: { ...cycles, months: updatedMonths } };
}

export type CloseCycleResult =
  | { ok: true; cycles: Cycles; newCycleId: string; newBucket: Record<string, unknown> | null; alreadyExists: boolean }
  | { ok: false; error: string };

/**
 * Clôture le cycle actif et démarre le suivant : reporte les soldes de
 * comptes/coffres comme point de départ (`opening`), le cycle clos reste
 * consultable dans l'historique. Port de newCycle() dans public/app.js:1536-1550.
 */
export function closeActiveCycle(seed: SeedData, state: Record<string, unknown>): CloseCycleResult {
  const ctx = resolveCycleContext(seed, state);
  const { M, cycles } = ctx;

  let y = M.year;
  let mi = parseInt(M.mm, 10) + 1;
  if (mi > 12) {
    mi = 1;
    y++;
  }
  const mm = String(mi).padStart(2, "0");
  const id = `${y}-${mm}`;

  const existing = cycles.months.find((m) => m.id === id);
  if (existing) {
    return { ok: true, cycles: { ...cycles, activeId: id }, newCycleId: id, newBucket: null, alreadyExists: true };
  }

  const closing = ctx.liveComptes();
  // displayNom se reporte comme objectif/epargne (même mécanisme baked-in) — nom (identité) ne bouge jamais.
  const coffresClose = ctx.liveCoffres().map((c) => ({ nom: c.nom, displayNom: c.displayNom, epargne: round(c.epargne), objectif: c.objectif, bloque: c.bloque, note: "" }));

  const meta: CycleMonth = {
    id,
    label: `${cap(MONTHS[mi - 1])} ${y}`,
    mm,
    year: y,
    monthName: MONTHS[mi - 1],
    seed: false,
    opening: {
      comptes: closing.filter((c) => c.type !== "placement").map((c) => ({ nom: c.nom, solde: round(c.solde), type: c.type, note: c.note || "" })),
      coffres: coffresClose,
    },
  };

  const updatedCycles: Cycles = { ...cycles, months: [...cycles.months, meta], activeId: id };
  const newBucket: Bucket = { newOps: [], dettePaid: {}, coffreOverrides: { ...ctx.coffreOverrides }, coffreBloqueOverrides: { ...ctx.coffreBloqueOverrides } };
  return { ok: true, cycles: updatedCycles, newCycleId: id, newBucket, alreadyExists: false };
}

export type SwitchCycleResult = { ok: true; cycles: Cycles } | { ok: false; error: string };

/**
 * Change le cycle actif sans le clôturer (consultation/saisie sur un cycle
 * existant, passé ou futur). Port de switchMonth() dans public/app.js:1528-1534.
 */
export function switchActiveCycle(state: Record<string, unknown>, cycleId: string): SwitchCycleResult {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  if (!cycles.months.find((m) => m.id === cycleId)) return { ok: false, error: "Cycle introuvable." };
  return { ok: true, cycles: { ...cycles, activeId: cycleId } };
}
