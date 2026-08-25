import "server-only";
import type { SeedData } from "./seed";

/**
 * Port serveur du moteur de cycles/comptes de public/app.js, partagé par les
 * endpoints qui recalculent l'état pour les clients qui n'exécutent pas
 * app.js (l'app mobile). Le web reste la référence : ces fonctions doivent
 * rester en phase avec setActive()/liveComptes()/liveKpis() côté client.
 */

export type Position = { code: string; nom?: string; quantite: number; pru: number; coursActuel: number };
export type PricePoint = { cours: number; date: string; ts: number };
export type Compte = { nom: string; solde: number; type: string; note?: string; positions?: Position[]; compteEspeces?: string; priceHistory?: Record<string, PricePoint[]> };
/**
 * `nom` est l'identité stable du coffre (matchée par norm() au compte lié, référencée en toutes
 * lettres par les opérations historiques) — ne JAMAIS l'écraser lors d'un renommage. `displayNom`
 * est le nom affiché (facultatif, retombe sur `nom`) : un renommage change uniquement ce champ,
 * donc zéro risque de casser le lien compte/opérations ou le match FLEETOS_INFO.coffre.
 */
export type Coffre = { nom: string; displayNom?: string; objectif: number; epargne: number; bloque: boolean; note?: string };
export type OpType = "dépense" | "revenu" | "virement" | "achat_titre" | "dividende" | "vente_titre";
export type Operation = {
  date?: string;
  lib?: string;
  type: OpType;
  compte: string;
  compteDest?: string;
  cat?: string;
  montant: number;
  note?: string;
  titre?: string;
  qte?: number;
  _ts?: number;
  _t?: string;
  _xlink?: string;
  _pretNo?: number;
  /** Lien vers l'id d'une UserDette (cycle.ts) : marque la vraie opération de remboursement générée quand la dette est cochée payée — voir setDettePaid() dans coffres.ts. */
  _detteRepay?: string;
};
export type CycleMonth = {
  id: string;
  label: string;
  mm: string;
  year: number;
  monthName: string;
  seed?: boolean;
  opening?: { comptes: Compte[]; coffres: Coffre[] };
  archive?: Operation[];
};
export type Cycles = {
  activeId: string;
  months: CycleMonth[];
  placements?: Compte[];
  budgets?: Record<string, number>;
  customComptes?: Compte[];
  customCoffres?: Coffre[];
  /** Secteur assigné à un titre (code -> secteur), pour l'allocation cible du Plan Bourse — voir boursePlan.ts. */
  titreSecteurs?: Record<string, string>;
  /** Catégories ajoutées par l'utilisateur, en plus des catégories par défaut — voir categories.ts. */
  customCategories?: { "dépense": { label: string; icon: string; color: string }[]; "revenu": { label: string; icon: string; color: string }[] };
  /** Icône/couleur personnalisées pour une catégorie (par défaut ou personnalisée), par libellé — voir categories.ts. */
  categoryStyleOverrides?: Record<string, { icon: string; color: string }>;
};
export type UserDette = {
  id: string;
  nom: string;
  montant: number;
  retrait?: string;
  echeance?: string;
  paid?: boolean;
  manual?: boolean;
  repayDate?: string;
  repayMonth?: string;
};
export type Bucket = {
  newOps?: Operation[];
  coffreOverrides?: Record<string, number>;
  /** Statut bloqué/accessible d'un coffre (nom interne -> bloque) — écrase la valeur de base (opening/seed/custom). Voir updateCoffreBloque() dans coffres.ts. */
  coffreBloqueOverrides?: Record<string, boolean>;
  /** Priorité d'affichage : nom interne -> index. Absent = ordre de base (baseCoffres()). */
  coffreOrder?: Record<string, number>;
  /** Renommage cosmétique : nom interne -> nom affiché (voir le commentaire sur `Coffre.displayNom`). */
  coffreDisplayNames?: Record<string, string>;
  /** Coffres supprimés (soft-delete, par nom interne) — voir deleteCoffre() dans coffres.ts. */
  coffreDeletes?: string[];
  opOverrides?: Record<string, Operation>;
  opDeletes?: number[];
  dettePaid?: Record<string, boolean>;
  userDettes?: UserDette[];
};

export const norm = (s: string) => (s || "").toLowerCase().replace(/coffre|\(.*?\)/g, "").replace(/[^a-zàâçéèêëîïôûùüÿñæœ' ]/g, "").trim();
export const round = (n: number) => Math.round(n);

export function positionsValue(c: Compte): number {
  return (c.positions ?? []).reduce((s, p) => s + (Number(p.quantite) || 0) * (Number(p.coursActuel) || 0), 0);
}

export function parseState<T>(state: Record<string, unknown>, key: string, fallback: T): T {
  const raw = state[key];
  return raw != null ? (raw as T) : fallback;
}

export function defaultCycles(): Cycles {
  return { activeId: "2026-06", months: [{ id: "2026-06", label: "Juin 2026", mm: "06", year: 2026, monthName: "juin", seed: true }] };
}

export function bucketKey(cycleId: string): string {
  return `m-${cycleId}`;
}

function reverseOp(o: Operation): Operation {
  if (o.type === "virement") return { type: "virement", compte: o.compteDest ?? "", compteDest: o.compte, montant: Math.abs(o.montant), cat: "", date: o.date, lib: o.lib };
  if (o.type === "dépense") return { type: "revenu", compte: o.compte, montant: Math.abs(o.montant), cat: o.cat, date: o.date, lib: o.lib };
  if (o.type === "revenu") return { type: "dépense", compte: o.compte, montant: -Math.abs(o.montant), cat: o.cat, date: o.date, lib: o.lib };
  return { type: o.type, compte: o.compte, montant: 0, cat: o.cat, date: o.date, lib: o.lib };
}

/**
 * Opérations d'un mois donné qui affectent RÉELLEMENT le solde reporté au mois suivant : les
 * opérations saisies en direct (`newOps`) et les correctifs à l'archive/seed (édition/suppression
 * d'une entrée déjà archivée). Ne comprend PAS l'archive/seed elle-même : son effet est déjà
 * reflété dans le solde d'ouverture du mois (voir baseComptes()/accountsSnapshotForMonth() dans
 * pilot.ts) — la rejouer en plus la compterait deux fois. À réserver à tout calcul de DELTA DE
 * SOLDE (épargne réelle...) ; pour des totaux revenus/dépenses/catégories, qui eux veulent tout
 * l'historique, utiliser resolvedOpsForMonth().
 */
export function balanceOpsForMonth(seed: SeedData, state: Record<string, unknown>, meta: CycleMonth): Operation[] {
  const bucket = parseState<Bucket>(state, bucketKey(meta.id), {});
  const opOverrides = bucket.opOverrides ?? {};
  const opDeletes = bucket.opDeletes ?? [];
  const raw = meta.seed ? seed.operations : meta.archive ?? [];
  const adj: Operation[] = [];
  opDeletes.forEach((i) => {
    const o = raw[i];
    if (o) adj.push(reverseOp(o));
  });
  Object.keys(opOverrides).forEach((k) => {
    const o = raw[Number(k)];
    if (o) {
      adj.push(reverseOp(o));
      adj.push(opOverrides[k]);
    }
  });
  return [...(bucket.newOps ?? []), ...adj];
}

/** Opérations résolues (archivées + overrides/deletes + ajoutées) d'un mois donné, actif ou non — voir monthOps() côté client. */
export function resolvedOpsForMonth(seed: SeedData, state: Record<string, unknown>, meta: CycleMonth): Operation[] {
  const bucket = parseState<Bucket>(state, bucketKey(meta.id), {});
  const opOverrides = bucket.opOverrides ?? {};
  const opDeletes = bucket.opDeletes ?? [];
  const raw = meta.seed ? seed.operations : meta.archive ?? [];
  const archived = raw
    .map((o, i) => {
      if (opDeletes.includes(i)) return null;
      return opOverrides[String(i)] ?? o;
    })
    .filter((o): o is Operation => o != null);
  return [...archived, ...(bucket.newOps ?? [])];
}

/** Flux net d'un mois résolu vers/depuis un compte donné — mêmes règles que liveComptes(). Partagé par FleetOS et le suivi du Plan Bourse. */
export function monthlyAccountDelta(ops: Operation[], compteName: string): number {
  let delta = 0;
  ops.forEach((o) => {
    const a = Math.abs(o.montant);
    if (o.type === "dépense" || o.type === "achat_titre") {
      if (o.compte === compteName) delta -= a;
    } else if (o.type === "revenu" || o.type === "dividende" || o.type === "vente_titre") {
      if (o.compte === compteName) delta += a;
    } else if (o.type === "virement") {
      if (o.compte === compteName) delta -= a;
      if (o.compteDest === compteName) delta += a;
    }
  });
  return delta;
}

export function resolveCycleContext(seed: SeedData, state: Record<string, unknown>) {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const M = cycles.months.find((m) => m.id === cycles.activeId) ?? cycles.months[0];
  const bucket = parseState<Bucket>(state, bucketKey(M.id), {});
  const newOps = bucket.newOps ?? [];
  const opOverrides = bucket.opOverrides ?? {};
  const opDeletes = bucket.opDeletes ?? [];
  const coffreOverrides = bucket.coffreOverrides ?? {};
  const coffreBloqueOverrides = bucket.coffreBloqueOverrides ?? {};
  const coffreOrder = bucket.coffreOrder ?? {};
  const coffreDisplayNames = bucket.coffreDisplayNames ?? {};
  const coffreDeletes = bucket.coffreDeletes ?? [];
  const deletedCoffreNorms = new Set(coffreDeletes.map(norm));
  const globalPlacements = cycles.placements ?? [];

  /*
   * `customComptes`/`customCoffres` ne portent que le solde INITIAL d'un
   * compte/coffre créé après coup (voir createAccount()/createCoffre()) : dès
   * qu'un cycle se clôture, son solde vécu est reporté comme n'importe quel
   * autre compte dans `opening.comptes`/`opening.coffres` du nouveau mois —
   * qui doit alors prévaloir. `custom` passe donc EN PREMIER dans le concat :
   * liveComptes()/liveCoffres() indexent par nom et gardent la DERNIÈRE
   * entrée rencontrée, donc l'entrée de mois (plus fraîche) écrase la
   * référence "custom" si les deux existent — sinon le solde repartait à sa
   * valeur de création à chaque clôture, quels que soient les mouvements
   * réels de la période.
   */
  function baseComptes(): Compte[] {
    const monthComptes = (M.seed ? seed.comptes : M.opening?.comptes ?? []).filter((c) => c.type !== "placement").map((c) => ({ ...c }));
    const placements = globalPlacements.map((c) => ({ ...c, solde: positionsValue(c) }));
    const custom = (cycles.customComptes ?? []).map((c) => ({ ...c }));
    // dédoublonne par nom (custom en premier, monthComptes l'emporte en cas de collision) : les consommateurs directs
    // de baseComptes() (ex. liste de comptes d'operations.ts) n'ont pas de dédup à eux, contrairement à liveComptes().
    const map = new Map<string, Compte>();
    custom.concat(monthComptes, placements).forEach((c) => map.set(c.nom, c));
    // le compte lié à un coffre supprimé disparaît avec lui (voir deleteCoffre() : n'autorisé que solde 0).
    return Array.from(map.values()).filter((c) => !deletedCoffreNorms.has(norm(c.nom)));
  }
  function baseCoffres(): Coffre[] {
    const seeded = (M.seed ? seed.coffres : M.opening?.coffres ?? []).map((c) => ({ ...c }));
    const custom = (cycles.customCoffres ?? []).map((c) => ({ ...c }));
    /*
     * `cycles.customCoffres` est global (pas borné au mois) : un coffre créé après coup y reste
     * pour toujours, même une fois baké dans `opening.coffres` du mois suivant (closeActiveCycle,
     * voir pilot.ts). Un Map indexé par nom, où custom passe en premier pour que seeded l'emporte
     * en cas de collision, garde par contre l'ordre d'INSERTION d'origine sur .set() d'une clé déjà
     * présente — un coffre custom resterait donc épinglé en tête pour toujours (priorité 1), quel
     * que soit l'ordre choisi par l'utilisateur les mois suivants. On sépare donc la RÉSOLUTION DE
     * VALEUR (seeded gagne) de l'ORDRE DE BASE (seeded/opening d'abord, dans son ordre déjà résolu ;
     * les coffres purement custom — jamais encore bakés — en fin de liste, pas en tête).
     */
    const map = new Map<string, Coffre>();
    custom.concat(seeded).forEach((c) => map.set(c.nom, c));
    const seededNoms = new Set(seeded.map((c) => c.nom));
    const order = [...seeded.map((c) => c.nom), ...custom.map((c) => c.nom).filter((n) => !seededNoms.has(n))];
    return order.map((n) => map.get(n)!).filter((c) => !coffreDeletes.includes(c.nom));
  }
  function archivedOpsRaw(): Operation[] {
    return M.seed ? seed.operations : M.archive ?? [];
  }
  function archivedOps(): (Operation & { _origIndex: number })[] {
    const raw = archivedOpsRaw();
    return raw
      .map((o, i) => {
        if (opDeletes.includes(i)) return null;
        const ov = opOverrides[String(i)];
        return ov ? { ...ov, _origIndex: i } : { ...o, _origIndex: i };
      })
      .filter((o): o is Operation & { _origIndex: number } => o != null);
  }
  function reverseOp(o: Operation): Operation {
    if (o.type === "virement") return { type: "virement", compte: o.compteDest ?? "", compteDest: o.compte, montant: Math.abs(o.montant), cat: "", date: o.date, lib: o.lib };
    if (o.type === "dépense") return { type: "revenu", compte: o.compte, montant: Math.abs(o.montant), cat: o.cat, date: o.date, lib: o.lib };
    if (o.type === "revenu") return { type: "dépense", compte: o.compte, montant: -Math.abs(o.montant), cat: o.cat, date: o.date, lib: o.lib };
    return { type: o.type, compte: o.compte, montant: 0, cat: o.cat, date: o.date, lib: o.lib };
  }
  function archAdjOps(): Operation[] {
    const out: Operation[] = [];
    const arch = archivedOpsRaw();
    opDeletes.forEach((i) => {
      const o = arch[i];
      if (o) out.push(reverseOp(o));
    });
    Object.keys(opOverrides).forEach((k) => {
      const o = arch[Number(k)];
      if (o) {
        out.push(reverseOp(o));
        out.push(opOverrides[k]);
      }
    });
    return out;
  }
  function baseDepense(): number {
    return archivedOps().reduce((s, o) => (o.type === "dépense" ? s + Math.abs(o.montant) : s), 0);
  }
  function baseRevenus(): number {
    return archivedOps().reduce((s, o) => (o.type === "revenu" ? s + Math.abs(o.montant) : s), 0);
  }
  function baseCategories(): Record<string, number> {
    const m: Record<string, number> = {};
    archivedOps().forEach((o) => {
      if (o.type === "dépense") {
        const l = o.cat || "Divers";
        m[l] = (m[l] || 0) + Math.abs(o.montant);
      }
    });
    return m;
  }
  function liveComptes(): Compte[] {
    const map: Record<string, Compte> = {};
    baseComptes().forEach((c) => (map[c.nom] = { ...c }));
    newOps.concat(archAdjOps()).forEach((o) => {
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
  function liveCoffres(): (Coffre & { epargne: number; displayNom: string })[] {
    const comptes = liveComptes();
    const withOrder = baseCoffres().map((c, i) => ({ c, order: coffreOrder[c.nom] ?? i }));
    withOrder.sort((a, b) => a.order - b.order);
    return withOrder.map(({ c }) => {
      const objectif = coffreOverrides[c.nom] > 0 ? coffreOverrides[c.nom] : c.objectif;
      const bloque = coffreBloqueOverrides[c.nom] ?? c.bloque;
      const acct = comptes.find((a) => norm(a.nom) === norm(c.nom));
      const displayNom = coffreDisplayNames[c.nom] || c.displayNom || c.nom;
      return { ...c, objectif, bloque, epargne: acct ? acct.solde : c.epargne, displayNom };
    });
  }
  function liveCategories(): { label: string; value: number }[] {
    const map = baseCategories();
    newOps
      .filter((o) => o.type === "dépense")
      .forEach((o) => {
        const l = o.cat || "Divers";
        map[l] = (map[l] || 0) + Math.abs(o.montant);
      });
    return Object.entries(map)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }

  return {
    seed,
    cycles,
    M,
    bucket,
    newOps,
    opOverrides,
    opDeletes,
    coffreOverrides,
    coffreBloqueOverrides,
    globalPlacements,
    baseComptes,
    baseCoffres,
    archivedOpsRaw,
    archivedOps,
    archAdjOps,
    baseDepense,
    baseRevenus,
    baseCategories,
    liveComptes,
    liveCoffres,
    liveCategories,
  };
}

export type CycleContext = ReturnType<typeof resolveCycleContext>;

export type CyclesMutationResult = { ok: true; cycles: Cycles } | { ok: false; error: string };

const ACCOUNT_TYPES = ["disponible", "épargne", "bloqué"] as const;

/** Crée un compte (global, comme cycles.placements — voir baseComptes()). */
export function createAccount(
  seed: SeedData,
  state: Record<string, unknown>,
  input: { nom: string; type: string; solde: number },
): CyclesMutationResult {
  const nom = (input.nom || "").trim();
  if (!nom) return { ok: false, error: "Nom manquant." };
  if (!(ACCOUNT_TYPES as readonly string[]).includes(input.type)) return { ok: false, error: "Type invalide." };
  if (!Number.isFinite(input.solde)) return { ok: false, error: "Solde invalide." };

  const ctx = resolveCycleContext(seed, state);
  if (ctx.baseComptes().some((c) => norm(c.nom) === norm(nom))) return { ok: false, error: "Un compte porte déjà ce nom." };

  const customComptes = [...(ctx.cycles.customComptes ?? []), { nom, type: input.type, solde: round(input.solde) }];
  return { ok: true, cycles: { ...ctx.cycles, customComptes } };
}

/** Crée un coffre d'épargne : un compte (type épargne/bloqué) + son objectif — voir baseCoffres(). */
export function createCoffre(
  seed: SeedData,
  state: Record<string, unknown>,
  input: { nom: string; objectif: number; bloque: boolean },
): CyclesMutationResult {
  const nom = (input.nom || "").trim();
  if (!nom) return { ok: false, error: "Nom manquant." };
  if (!Number.isFinite(input.objectif) || input.objectif <= 0) return { ok: false, error: "Objectif invalide." };

  const ctx = resolveCycleContext(seed, state);
  if (ctx.baseComptes().some((c) => norm(c.nom) === norm(nom))) return { ok: false, error: "Un compte porte déjà ce nom." };
  if (ctx.baseCoffres().some((c) => norm(c.nom) === norm(nom))) return { ok: false, error: "Un coffre porte déjà ce nom." };

  const customComptes = [...(ctx.cycles.customComptes ?? []), { nom, type: input.bloque ? "bloqué" : "épargne", solde: 0 }];
  const customCoffres = [...(ctx.cycles.customCoffres ?? []), { nom, objectif: round(input.objectif), epargne: 0, bloque: input.bloque }];
  return { ok: true, cycles: { ...ctx.cycles, customComptes, customCoffres } };
}
