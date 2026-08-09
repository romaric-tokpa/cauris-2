import "server-only";
import type { SeedData } from "./seed";
import { computeBourse } from "./bourse";
import { monthlyAccountDelta, resolveCycleContext, resolvedOpsForMonth, round } from "./cycle";
import { getMetaValue, setMetaValue } from "./db";

/**
 * Plan d'investissement BRVM sur 40 ans (2026 → 2065), importé de la simulation personnelle
 * "BRVM_Simulation_v4" — même logique que FleetOS (src/lib/fleetos.ts) : une trajectoire cible
 * figée, comparée à la réalité vécue (ici : la valorisation réelle du portefeuille Bourse,
 * cf. computeBourse()). Les trois scénarios ne sont pas des prévisions mais trois régimes que
 * le marché BRVM a réellement traversés (voir périodes de référence ci-dessous).
 */

export const BOURSE_PLAN_INFO = {
  capitalDepart: 26100,
  dateCapitalDepart: "23/07/2026",
  anneeNaissance: 2000,
  tauxIRVM: 0.12,
  fraisVersement: 0.01,
  inflationAnnuelle: 0.025,
  horizon: "2065 (65 ans)",
};

export type BourseScenarioKey = "pessimiste" | "central" | "optimiste";

export const BOURSE_SCENARIOS: Record<BourseScenarioKey, { label: string; periode: string; rendementNetAnnuel: number }> = {
  pessimiste: { label: "Pessimiste", periode: "2016 → 2025", rendementNetAnnuel: 0.0493 },
  central: { label: "Central", periode: "1998 → 2025", rendementNetAnnuel: 0.0926 },
  optimiste: { label: "Optimiste", periode: "1998 → 2026", rendementNetAnnuel: 0.106 },
};

/** Palier valable jusqu'au suivant ; le dernier reste stable au-delà (voir versementCibleMois()). */
export const BOURSE_ESCALIER: { annee: number; versementMois: number }[] = [
  { annee: 2026, versementMois: 50000 },
  { annee: 2027, versementMois: 100000 },
  { annee: 2029, versementMois: 150000 },
  { annee: 2031, versementMois: 200000 },
  { annee: 2033, versementMois: 250000 },
  { annee: 2035, versementMois: 300000 },
  { annee: 2037, versementMois: 350000 },
  { annee: 2039, versementMois: 400000 },
];

export function versementCibleMois(annee: number): number {
  let v = BOURSE_ESCALIER[0].versementMois;
  for (const p of BOURSE_ESCALIER) if (p.annee <= annee) v = p.versementMois;
  return v;
}

export type BoursePlanRow = {
  annee: number;
  age: number;
  versementMois: number;
  verseAnnee: number;
  verseCumule: number;
  capitalPessimiste: number;
  capitalCentral: number;
  capitalOptimiste: number;
  /** Scénario central ramené en pouvoir d'achat 2026 (inflation 2,5 %/an) — seul chiffre comparable au revenu actuel. */
  centralFcfa2026: number;
  /** Part du revenu net mensuel qui part à la BRVM cette année-là. */
  tauxEffort: number;
};

export const BOURSE_PLAN: BoursePlanRow[] = [
  { annee: 2026, age: 26, versementMois: 50000, verseAnnee: 250000, verseCumule: 250000, capitalPessimiste: 276126, capitalCentral: 278275, capitalOptimiste: 278928, centralFcfa2026: 271488, tauxEffort: 0.0735 },
  { annee: 2027, age: 27, versementMois: 100000, verseAnnee: 1200000, verseCumule: 1450000, capitalPessimiste: 1504349, capitalCentral: 1541658, capitalOptimiste: 1553161, centralFcfa2026: 1467372, tauxEffort: 0.0909 },
  { annee: 2028, age: 28, versementMois: 100000, verseAnnee: 1200000, verseCumule: 2650000, capitalPessimiste: 2793124, capitalCentral: 2922030, capitalOptimiste: 2962464, centralFcfa2026: 2713395, tauxEffort: 0.0883 },
  { annee: 2029, age: 29, versementMois: 150000, verseAnnee: 1800000, verseCumule: 4450000, capitalPessimiste: 4752741, capitalCentral: 5049032, capitalOptimiste: 5143486, centralFcfa2026: 4574174, tauxEffort: 0.1285 },
  { annee: 2030, age: 30, versementMois: 150000, verseAnnee: 1800000, verseCumule: 6250000, capitalPessimiste: 6808967, capitalCentral: 7372994, capitalOptimiste: 7555696, centralFcfa2026: 6516652, tauxEffort: 0.1248 },
  { annee: 2031, age: 31, versementMois: 200000, verseAnnee: 2400000, verseCumule: 8650000, capitalPessimiste: 9573871, capitalCentral: 10530962, capitalOptimiste: 10845934, centralFcfa2026: 9080816, tauxEffort: 0.1615 },
  { annee: 2032, age: 32, versementMois: 200000, verseAnnee: 2400000, verseCumule: 11050000, capitalPessimiste: 12475084, capitalCentral: 13981359, capitalOptimiste: 14484938, centralFcfa2026: 11762031, tauxEffort: 0.1568 },
  { annee: 2033, age: 33, versementMois: 250000, verseAnnee: 3000000, verseCumule: 14050000, capitalPessimiste: 16126632, capitalCentral: 18370069, capitalOptimiste: 19132009, centralFcfa2026: 15077171, tauxEffort: 0.1903 },
  { annee: 2034, age: 34, versementMois: 250000, verseAnnee: 3000000, verseCumule: 17050000, capitalPessimiste: 19958201, capitalCentral: 23165174, capitalOptimiste: 24271671, centralFcfa2026: 18549012, tauxEffort: 0.1848 },
  { annee: 2035, age: 35, versementMois: 300000, verseAnnee: 3600000, verseCumule: 20650000, capitalPessimiste: 24585973, capitalCentral: 29023112, capitalOptimiste: 30578469, centralFcfa2026: 22672809, tauxEffort: 0.2153 },
  { annee: 2036, age: 36, versementMois: 300000, verseAnnee: 3600000, verseCumule: 24250000, capitalPessimiste: 29441893, capitalCentral: 35423496, capitalOptimiste: 37553789, centralFcfa2026: 26997833, tauxEffort: 0.209 },
  { annee: 2037, age: 37, versementMois: 350000, verseAnnee: 4200000, verseCumule: 28450000, capitalPessimiste: 35144515, capitalCentral: 43035363, capitalOptimiste: 45890826, centralFcfa2026: 31999198, tauxEffort: 0.2368 },
  { annee: 2038, age: 38, versementMois: 350000, verseAnnee: 4200000, verseCumule: 32650000, capitalPessimiste: 41128277, capitalCentral: 51352089, capitalOptimiste: 55111589, centralFcfa2026: 37251852, tauxEffort: 0.2299 },
  { annee: 2039, age: 39, versementMois: 400000, verseAnnee: 4800000, verseCumule: 37450000, capitalPessimiste: 48014344, capitalCentral: 61057751, capitalOptimiste: 65932086, centralFcfa2026: 43212231, tauxEffort: 0.255 },
  { annee: 2040, age: 40, versementMois: 400000, verseAnnee: 4800000, verseCumule: 42250000, capitalPessimiste: 55239893, capitalCentral: 71662157, capitalOptimiste: 77899556, centralFcfa2026: 49480251, tauxEffort: 0.2476 },
  { annee: 2041, age: 41, versementMois: 400000, verseAnnee: 4800000, verseCumule: 47050000, capitalPessimiste: 62821662, capitalCentral: 83248531, capitalOptimiste: 91135578, centralFcfa2026: 56078286, tauxEffort: 0.2404 },
  { annee: 2042, age: 42, versementMois: 400000, verseAnnee: 4800000, verseCumule: 51850000, capitalPessimiste: 70777213, capitalCentral: 95907803, capitalOptimiste: 105774619, centralFcfa2026: 63030134, tauxEffort: 0.2334 },
  { annee: 2043, age: 43, versementMois: 400000, verseAnnee: 4800000, verseCumule: 56650000, capitalPessimiste: 79124972, capitalCentral: 109739324, capitalOptimiste: 121965397, centralFcfa2026: 70361113, tauxEffort: 0.2266 },
  { annee: 2044, age: 44, versementMois: 400000, verseAnnee: 4800000, verseCumule: 61450000, capitalPessimiste: 87884275, capitalCentral: 124851643, capitalOptimiste: 139872398, centralFcfa2026: 78098163, tauxEffort: 0.22 },
  { annee: 2045, age: 45, versementMois: 400000, verseAnnee: 4800000, verseCumule: 66250000, capitalPessimiste: 97075413, capitalCentral: 141363364, capitalOptimiste: 159677542, centralFcfa2026: 86269953, tauxEffort: 0.2136 },
  { annee: 2046, age: 46, versementMois: 400000, verseAnnee: 4800000, verseCumule: 71050000, capitalPessimiste: 106719673, capitalCentral: 159404070, capitalOptimiste: 181582030, centralFcfa2026: 94906997, tauxEffort: 0.2074 },
  { annee: 2047, age: 47, versementMois: 400000, verseAnnee: 4800000, verseCumule: 75850000, capitalPessimiste: 116839395, capitalCentral: 179115345, capitalOptimiste: 205808394, centralFcfa2026: 104041776, tauxEffort: 0.2013 },
  { annee: 2048, age: 48, versementMois: 400000, verseAnnee: 4800000, verseCumule: 80650000, capitalPessimiste: 127458020, capitalCentral: 200651884, capitalOptimiste: 232602753, centralFcfa2026: 113708869, tauxEffort: 0.1955 },
  { annee: 2049, age: 49, versementMois: 400000, verseAnnee: 4800000, verseCumule: 85450000, capitalPessimiste: 138600143, capitalCentral: 224182707, capitalOptimiste: 262237314, centralFcfa2026: 123945093, tauxEffort: 0.1898 },
  { annee: 2050, age: 50, versementMois: 400000, verseAnnee: 4800000, verseCumule: 90250000, capitalPessimiste: 150291572, capitalCentral: 249892484, capitalOptimiste: 295013138, centralFcfa2026: 134789654, tauxEffort: 0.1843 },
  { annee: 2051, age: 51, versementMois: 400000, verseAnnee: 4800000, verseCumule: 95050000, capitalPessimiste: 162559389, capitalCentral: 277982986, capitalOptimiste: 331263200, centralFcfa2026: 146284299, tauxEffort: 0.1789 },
  { annee: 2052, age: 52, versementMois: 400000, verseAnnee: 4800000, verseCumule: 99850000, capitalPessimiste: 175432010, capitalCentral: 308674669, capitalOptimiste: 371355768, centralFcfa2026: 158473491, tauxEffort: 0.1737 },
  { annee: 2053, age: 53, versementMois: 400000, verseAnnee: 4800000, verseCumule: 104650000, capitalPessimiste: 188939250, capitalCentral: 342208402, capitalOptimiste: 415698149, centralFcfa2026: 171404586, tauxEffort: 0.1686 },
  { annee: 2054, age: 54, versementMois: 400000, verseAnnee: 4800000, verseCumule: 109450000, capitalPessimiste: 203112398, capitalCentral: 378847358, capitalOptimiste: 464740821, centralFcfa2026: 185128024, tauxEffort: 0.1637 },
  { annee: 2055, age: 55, versementMois: 400000, verseAnnee: 4800000, verseCumule: 114250000, capitalPessimiste: 217984281, capitalCentral: 418879082, capitalOptimiste: 518982017, centralFcfa2026: 199697538, tauxEffort: 0.1589 },
  { annee: 2056, age: 56, versementMois: 400000, verseAnnee: 4800000, verseCumule: 119050000, capitalPessimiste: 233589349, capitalCentral: 462617743, capitalOptimiste: 578972780, centralFcfa2026: 215170366, tauxEffort: 0.1543 },
  { annee: 2057, age: 57, versementMois: 400000, verseAnnee: 4800000, verseCumule: 123850000, capitalPessimiste: 249963746, capitalCentral: 510406604, capitalOptimiste: 645322564, centralFcfa2026: 231607486, tauxEffort: 0.1498 },
  { annee: 2058, age: 58, versementMois: 400000, verseAnnee: 4800000, verseCumule: 128650000, capitalPessimiste: 267145401, capitalCentral: 562620714, capitalOptimiste: 718705425, centralFcfa2026: 249073865, tauxEffort: 0.1454 },
  { annee: 2059, age: 59, versementMois: 400000, verseAnnee: 4800000, verseCumule: 133450000, capitalPessimiste: 285174112, capitalCentral: 619669851, capitalOptimiste: 799866869, centralFcfa2026: 267638719, tauxEffort: 0.1412 },
  { annee: 2060, age: 60, versementMois: 400000, verseAnnee: 4800000, verseCumule: 138250000, capitalPessimiste: 304091638, capitalCentral: 682001737, capitalOptimiste: 889631426, centralFcfa2026: 287375799, tauxEffort: 0.1371 },
  { annee: 2061, age: 61, versementMois: 400000, verseAnnee: 4800000, verseCumule: 143050000, capitalPessimiste: 323941799, capitalCentral: 750105556, capitalOptimiste: 988911026, centralFcfa2026: 308363686, tauxEffort: 0.1331 },
  { annee: 2062, age: 62, versementMois: 400000, verseAnnee: 4800000, verseCumule: 147850000, capitalPessimiste: 344770572, capitalCentral: 824515789, capitalOptimiste: 1098714264, centralFcfa2026: 330686113, tauxEffort: 0.1292 },
  { annee: 2063, age: 63, versementMois: 400000, verseAnnee: 4800000, verseCumule: 152650000, capitalPessimiste: 366626203, capitalCentral: 905816409, capitalOptimiste: 1220156645, centralFcfa2026: 354432305, tauxEffort: 0.1255 },
  { annee: 2064, age: 64, versementMois: 400000, verseAnnee: 4800000, verseCumule: 157450000, capitalPessimiste: 389559318, capitalCentral: 994645467, capitalOptimiste: 1354471918, centralFcfa2026: 379697342, tauxEffort: 0.1218 },
  { annee: 2065, age: 65, versementMois: 400000, verseAnnee: 4800000, verseCumule: 162250000, capitalPessimiste: 413623034, capitalCentral: 1091700096, capitalOptimiste: 1503024611, centralFcfa2026: 406582548, tauxEffort: 0.1183 },
];

function planRowForYear(annee: number): BoursePlanRow {
  return BOURSE_PLAN.find((r) => r.annee === annee) ?? (annee < BOURSE_PLAN[0].annee ? BOURSE_PLAN[0] : BOURSE_PLAN[BOURSE_PLAN.length - 1]);
}

/**
 * Coffre d'épargne dédié à la Bourse (comme « Projet FleetOS ») : les versements mensuels y
 * atterrissent réellement (virement), et tous les 3 mois l'argent en sort vers un achat_titre —
 * le solde du coffre redescend naturellement à chaque achat, sans logique spéciale à écrire.
 */
export const BOURSE_SAVINGS_COFFRE = "Épargne Bourse";

/**
 * Allocation cible par secteur — importée de "BRVM_Simulation_v4" (onglet "Allocation cible").
 * `titreSuggere` n'est qu'une piste par défaut (le secteur réel d'un achat reste choisi à la main,
 * voir AchatInput.secteur dans bourse.ts) : elle sert juste à préremplir le formulaire d'achat.
 */
export const BOURSE_ALLOCATIONS: { secteur: string; ciblePct: number; titreSuggere: string }[] = [
  { secteur: "Télécoms", ciblePct: 0.25, titreSuggere: "SNTS" },
  { secteur: "Banques/Finance", ciblePct: 0.3, titreSuggere: "BOAC" },
  { secteur: "Agro-industrie", ciblePct: 0.15, titreSuggere: "SPHC" },
  { secteur: "Énergie/Distribution", ciblePct: 0.15, titreSuggere: "TTLC" },
  { secteur: "Industrie/Conso/Autre", ciblePct: 0.15, titreSuggere: "SEMC" },
];

export type AllocationSecteur = {
  secteur: string;
  ciblePct: number;
  titreSuggere: string;
  valeurActuelle: number;
  pctActuel: number;
  ecart: number;
  besoin: number;
};

export type AllocationCibleResponse = {
  contribution: number;
  valorisationTotale: number;
  nonClasse: number;
  secteurs: AllocationSecteur[];
};

/**
 * Rebalancement par nouvelle contribution : le "besoin" d'un secteur est ce qui manque pour
 * qu'il atteigne sa part cible du portefeuille FUTUR (actuel + contribution) — brut = (total +
 * contribution) × cible% − valeur actuelle du secteur, plafonné à 0 (un secteur déjà en surpoids
 * ne "consomme" pas de contribution). Les besoins bruts sont ensuite renormalisés pour sommer
 * exactement à la contribution disponible (répartition proportionnelle aux besoins restants).
 * Même modèle que "BRVM_Simulation_v4" (onglet Allocation cible, lignes 6-12).
 */
function computeAllocationCible(seed: SeedData, state: Record<string, unknown>): AllocationCibleResponse {
  const bourse = computeBourse(seed, state);
  const ctx = resolveCycleContext(seed, state);
  const titreSecteurs = ctx.cycles.titreSecteurs ?? {};
  const coffre = ctx.liveCoffres().find((c) => c.nom === BOURSE_SAVINGS_COFFRE);
  const contribution = coffre ? round(coffre.epargne) : 0;

  const valeurBySecteur: Record<string, number> = {};
  let nonClasse = 0;
  bourse.positions.forEach((p) => {
    const s = titreSecteurs[p.code];
    if (s && BOURSE_ALLOCATIONS.some((a) => a.secteur === s)) valeurBySecteur[s] = (valeurBySecteur[s] || 0) + p.valorisation;
    else nonClasse += p.valorisation;
  });

  const totalActuel = bourse.valorisation;
  const futurTotal = totalActuel + contribution;

  const raw = BOURSE_ALLOCATIONS.map((a) => {
    const valeurActuelle = round(valeurBySecteur[a.secteur] || 0);
    const besoinBrut = Math.max(0, futurTotal * a.ciblePct - valeurActuelle);
    return { a, valeurActuelle, besoinBrut };
  });
  const sumBesoin = raw.reduce((s, r) => s + r.besoinBrut, 0);

  const secteurs: AllocationSecteur[] = raw.map(({ a, valeurActuelle, besoinBrut }) => {
    const pctActuel = totalActuel > 0 ? valeurActuelle / totalActuel : 0;
    const besoin = sumBesoin > 0 ? round((besoinBrut / sumBesoin) * contribution) : 0;
    return { secteur: a.secteur, ciblePct: a.ciblePct, titreSuggere: a.titreSuggere, valeurActuelle, pctActuel, ecart: pctActuel - a.ciblePct, besoin };
  });

  return { contribution, valorisationTotale: round(totalActuel), nonClasse: round(nonClasse), secteurs };
}

/** Premier mois réellement suivi (avant, le plan n'existait pas encore — rien à afficher). */
const PLAN_START = { annee: 2026, mm: 7 };

const MOIS_LABELS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

export type BourseMonthTracking = {
  mm: string;
  label: string;
  versementCible: number;
  /** Flux net réel vers le coffre Épargne Bourse ce mois — null si le mois n'a pas encore de cycle (pas encore vécu). */
  epargneReelle: number | null;
  /** Mois d'achat (3e du trimestre calendaire : mars, juin, septembre, décembre) — le reste sont des mois d'accumulation. */
  isBuyMonth: boolean;
};

/** Suivi mensuel de l'épargne réelle vers le coffre Épargne Bourse, pour l'année donnée — démarre en juillet 2026, pas avant. */
function computeMonthlyTracking(seed: SeedData, state: Record<string, unknown>, annee: number, versementCible: number): BourseMonthTracking[] {
  const ctx = resolveCycleContext(seed, state);
  return MOIS_LABELS.map((label, i) => {
    const moisNum = i + 1;
    const mm = String(moisNum).padStart(2, "0");
    const meta = ctx.cycles.months.find((m) => m.id === `${annee}-${mm}`);
    const epargneReelle = meta ? round(monthlyAccountDelta(resolvedOpsForMonth(seed, state, meta), BOURSE_SAVINGS_COFFRE)) : null;
    return { mm, label, versementCible, epargneReelle, isBuyMonth: moisNum % 3 === 0 };
  }).filter((m) => annee > PLAN_START.annee || (annee === PLAN_START.annee && Number(m.mm) >= PLAN_START.mm));
}

/**
 * Dettes de retard — un mois dont l'épargne réelle n'a pas atteint la cible AVANT son échéance
 * (le 10 du mois suivant) devient une dette envers le plan, remboursable comme les dettes de
 * coffre existantes (même geste : un bouton "Payé", purement déclaratif — voir coffres.ts).
 */
export type BourseDette = {
  id: string;
  label: string;
  cible: number;
  reel: number;
  montant: number;
  echeance: string;
  paid: boolean;
};

function moisApresDix(annee: number, mois: number): Date {
  let a = annee;
  let m = mois + 1;
  if (m > 12) {
    m = 1;
    a += 1;
  }
  return new Date(a, m - 1, 10);
}

/** Parcourt chaque mois depuis le début du plan jusqu'à aujourd'hui, et retient ceux en retard dont l'échéance est dépassée. */
function computeBourseDettes(seed: SeedData, state: Record<string, unknown>, dettesPaid: Set<string>): BourseDette[] {
  const ctx = resolveCycleContext(seed, state);
  const now = new Date();
  const out: BourseDette[] = [];

  let annee = PLAN_START.annee;
  let mois = PLAN_START.mm;
  while (annee < now.getFullYear() || (annee === now.getFullYear() && mois <= now.getMonth() + 1)) {
    const mm = String(mois).padStart(2, "0");
    const versementCible = versementCibleMois(annee);
    const meta = ctx.cycles.months.find((m) => m.id === `${annee}-${mm}`);
    const epargneReelle = meta ? Math.max(0, round(monthlyAccountDelta(resolvedOpsForMonth(seed, state, meta), BOURSE_SAVINGS_COFFRE))) : 0;
    const echeance = moisApresDix(annee, mois);
    const id = `${annee}-${mm}`;

    if (epargneReelle < versementCible && now >= echeance) {
      out.push({
        id,
        label: `${MOIS_LABELS[mois - 1]} ${annee}`,
        cible: versementCible,
        reel: epargneReelle,
        montant: versementCible - epargneReelle,
        echeance: `10/${String(echeance.getMonth() + 1).padStart(2, "0")}/${echeance.getFullYear()}`,
        paid: dettesPaid.has(id),
      });
    }

    mois += 1;
    if (mois > 12) {
      mois = 1;
      annee += 1;
    }
  }
  return out;
}

/** Mois dont l'échéance (10 du mois suivant) tombe demain, si sa cible n'est pas encore atteinte — pour le rappel push 24h avant. */
export function checkUpcomingDeadline(seed: SeedData, state: Record<string, unknown>): { label: string; montantManquant: number } | null {
  const ctx = resolveCycleContext(seed, state);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (tomorrow.getDate() !== 10) return null;

  let annee = tomorrow.getFullYear();
  let mois = tomorrow.getMonth(); // 0-indexé "mois de demain" == mois concerné 1-indexé, sauf janvier
  if (mois === 0) {
    mois = 12;
    annee -= 1;
  }
  if (annee < PLAN_START.annee || (annee === PLAN_START.annee && mois < PLAN_START.mm)) return null;

  const mm = String(mois).padStart(2, "0");
  const versementCible = versementCibleMois(annee);
  const meta = ctx.cycles.months.find((m) => m.id === `${annee}-${mm}`);
  const epargneReelle = meta ? Math.max(0, round(monthlyAccountDelta(resolvedOpsForMonth(seed, state, meta), BOURSE_SAVINGS_COFFRE))) : 0;
  if (epargneReelle >= versementCible) return null;

  return { label: `${MOIS_LABELS[mois - 1]} ${annee}`, montantManquant: versementCible - epargneReelle };
}

const DETTES_PAID_META_KEY = "bourse_plan_dettes_paid";

export async function getBourseDettesPaid(): Promise<Set<string>> {
  const raw = await getMetaValue(DETTES_PAID_META_KEY);
  if (!raw) return new Set();
  try {
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

export async function setBourseDettePaid(id: string, paid: boolean): Promise<void> {
  const cur = await getBourseDettesPaid();
  if (paid) cur.add(id);
  else cur.delete(id);
  await setMetaValue(DETTES_PAID_META_KEY, JSON.stringify([...cur]));
}

export type BourseYearStatus = "ouverte" | "cloturee";
const YEAR_STATUS_META_KEY = "bourse_plan_years";

/** Statut ouverte/clôturée par année — purement déclaratif (aucun impact sur comptes/opérations), pour le suivi visuel. */
export async function getBourseYearStatuses(): Promise<Record<string, BourseYearStatus>> {
  const raw = await getMetaValue(YEAR_STATUS_META_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export async function setBourseYearStatus(annee: number, status: BourseYearStatus): Promise<void> {
  const cur = await getBourseYearStatuses();
  cur[String(annee)] = status;
  await setMetaValue(YEAR_STATUS_META_KEY, JSON.stringify(cur));
}

export type BoursePlanSummary = {
  annee: number;
  rowPlan: BoursePlanRow;
  versementCible: number;
  valorisationReelle: number;
  ecartVsCentral: number;
  epargneCoffre: number;
};

export type BoursePlanResponse = {
  info: typeof BOURSE_PLAN_INFO;
  scenarios: typeof BOURSE_SCENARIOS;
  escalier: typeof BOURSE_ESCALIER;
  summary: BoursePlanSummary;
  plan: (BoursePlanRow & { statut: BourseYearStatus })[];
  suiviMensuel: BourseMonthTracking[];
  dettes: BourseDette[];
  allocationCible: AllocationCibleResponse;
};

/** Valorisation réelle (computeBourse().valorisation, tout le portefeuille Bourse) vs trajectoire cible de l'année en cours. */
export function computeBoursePlan(
  seed: SeedData,
  state: Record<string, unknown>,
  yearStatuses: Record<string, BourseYearStatus>,
  dettesPaid: Set<string>,
): BoursePlanResponse {
  const bourse = computeBourse(seed, state);
  const ctx = resolveCycleContext(seed, state);
  const annee = new Date().getFullYear();
  const rowPlan = planRowForYear(annee);
  const versementCible = versementCibleMois(annee);
  const coffre = ctx.liveCoffres().find((c) => c.nom === BOURSE_SAVINGS_COFFRE);

  return {
    info: BOURSE_PLAN_INFO,
    scenarios: BOURSE_SCENARIOS,
    escalier: BOURSE_ESCALIER,
    summary: {
      annee,
      rowPlan,
      versementCible,
      valorisationReelle: Math.round(bourse.valorisation),
      ecartVsCentral: Math.round(bourse.valorisation - rowPlan.capitalCentral),
      epargneCoffre: coffre ? round(coffre.epargne) : 0,
    },
    plan: BOURSE_PLAN.map((row) => ({ ...row, statut: yearStatuses[String(row.annee)] ?? "ouverte" })),
    suiviMensuel: computeMonthlyTracking(seed, state, annee, versementCible),
    dettes: computeBourseDettes(seed, state, dettesPaid),
    allocationCible: computeAllocationCible(seed, state),
  };
}
