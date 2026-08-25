import "server-only";
import type { SeedData } from "./seed";
import { bucketKey, resolveCycleContext, round, type Bucket, type Operation, type UserDette } from "./cycle";

/** Coffres & dettes — voir renderCoffres() dans public/app.js pour l'équivalent client. */

type SeedDette = { nom: string; montant: number; retrait?: string; echeance?: string };

export type CoffreItem = {
  /** Identité interne stable — à utiliser pour les appels PATCH/DELETE, jamais affichée. */
  id: string;
  /** Nom affiché (résolu depuis le renommage éventuel) — c'est ce que montrait déjà `nom` avant. */
  nom: string;
  epargne: number;
  objectif: number;
  bloque: boolean;
  pct: number;
  rank: string;
  status: "done" | "warn" | "normal";
  note?: string;
};

export type DetteItem = {
  id: string;
  nom: string;
  montant: number;
  retrait?: string;
  echeance?: string;
  paid: boolean;
  source: "seed" | "manuel" | "auto";
  /** Compte débité par l'opération d'origine (dépense/virement liée via `_xlink`) — sert de compte de remboursement par défaut. Absent pour les dettes seed ou sans opération liée retrouvée. */
  compte?: string;
  /** Compte réellement crédité par le remboursement (opération liée via `_detteRepay`) — peut différer de `compte` si un autre compte a été choisi. Présent seulement une fois la dette payée. */
  repayCompte?: string;
};

export type CoffresResponse = {
  overview: { total: number; accessible: number; bloquee: number };
  coffres: CoffreItem[];
  detteReste: number;
  dettes: DetteItem[];
  dettesNote?: string;
  /** Comptes disponibles comme destination de remboursement d'une dette — voir setDettePaid(). */
  accounts: { nom: string; type: string }[];
};

export function computeCoffres(seed: SeedData, state: Record<string, unknown>): CoffresResponse {
  const ctx = resolveCycleContext(seed, state);
  const cofs = ctx.liveCoffres();

  const total = cofs.reduce((s, c) => s + c.epargne, 0);
  const accessible = cofs.filter((c) => !c.bloque).reduce((s, c) => s + c.epargne, 0);
  const bloquee = cofs.filter((c) => c.bloque).reduce((s, c) => s + c.epargne, 0);

  let prio = 0;
  const coffres: CoffreItem[] = cofs.map((c) => {
    const pct = c.objectif ? Math.min(100, (c.epargne / c.objectif) * 100) : 0;
    const warn = /⚠/.test(c.note || "");
    const done = c.objectif > 0 && c.epargne >= c.objectif;
    const rank = c.bloque ? "Épargne bloquée" : `Priorité ${++prio}`;
    return {
      id: c.nom,
      nom: c.displayNom,
      epargne: round(c.epargne),
      objectif: round(c.objectif),
      bloque: c.bloque,
      pct: Math.round(pct * 10) / 10,
      rank,
      status: done ? "done" : warn ? "warn" : "normal",
      note: (c.note || "").replace(/⚠\s*/, "") || undefined,
    };
  });

  const dettePaid = ctx.bucket.dettePaid ?? {};
  const userDettes = ctx.bucket.userDettes ?? [];
  const seedDettes = ctx.M.seed ? ((seed.dettes as SeedDette[]) ?? []) : [];
  const newOps = ctx.bucket.newOps ?? [];

  const seedItems: DetteItem[] = seedDettes.map((d, i) => ({
    id: `seed-${i}`,
    nom: d.nom,
    montant: round(d.montant),
    retrait: d.retrait,
    echeance: d.echeance,
    paid: !!dettePaid[String(i)],
    source: "seed",
  }));
  const userItems: DetteItem[] = userDettes.map((d) => {
    const linkedOp = newOps.find((o) => o._xlink === d.id && (o.type === "dépense" || o.type === "virement"));
    const repayOp = newOps.find((o) => o._detteRepay === d.id);
    return {
      id: d.id,
      nom: d.nom,
      montant: round(d.montant),
      retrait: d.retrait,
      echeance: d.echeance,
      paid: !!d.paid,
      source: d.manual ? "manuel" : "auto",
      compte: linkedOp?.compte,
      repayCompte: repayOp?.compte,
    };
  });

  const allDettes = [...seedItems, ...userItems];
  const detteReste = allDettes.filter((d) => !d.paid).reduce((s, d) => s + d.montant, 0);

  const accounts = ctx
    .baseComptes()
    .filter((c) => c.type !== "placement")
    .map((c) => ({ nom: c.nom, type: c.type }));

  return {
    overview: { total: round(total), accessible: round(accessible), bloquee: round(bloquee) },
    coffres,
    detteReste: round(detteReste),
    dettes: allDettes,
    dettesNote: ctx.M.seed ? seed.dettesNote : undefined,
    accounts,
  };
}

export type DetteMutationResult = { ok: true; cycleId: string; updatedBucket: Record<string, unknown> } | { ok: false; error: string };

/**
 * Marque (ou démarque) une dette payée — id `seed-<index>` (dette du seed) ou l'id d'une dette
 * utilisateur. Une dette utilisateur liée à une opération de dépense/virement (via `_xlink`, voir
 * appendOperation() dans operations.ts) déclenche un vrai remboursement quand elle passe payée :
 * une opération de revenu est créée pour un montant identique — l'argent "revient", comme si
 * l'utilisateur s'était prêté à lui-même. Par défaut le remboursement crédite le MÊME compte que
 * la dépense d'origine ; `compte` permet de choisir une autre destination (ex. l'argent a été rendu
 * en espèces alors que la dépense était sur un compte bancaire). Démarquer la dette retire cette
 * opération de remboursement. Les dettes seed restent purement déclaratives (aucune opération
 * d'origine à retrouver, `compte` est ignoré pour elles).
 */
export function setDettePaid(seed: SeedData, state: Record<string, unknown>, id: string, paid: boolean, compte?: string): DetteMutationResult {
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};

  const seedMatch = /^seed-(\d+)$/.exec(id);
  if (seedMatch) {
    const seedDettes = ctx.M.seed ? (seed.dettes as { nom: string }[] | undefined) ?? [] : [];
    if (!seedDettes[Number(seedMatch[1])]) return { ok: false, error: "Dette introuvable." };
    const dettePaid: Bucket["dettePaid"] = { ...((rawBucket.dettePaid as Record<string, boolean>) ?? {}), [seedMatch[1]]: paid };
    return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, dettePaid } };
  }

  const userDettes = Array.isArray(rawBucket.userDettes) ? (rawBucket.userDettes as UserDette[]) : [];
  const idx = userDettes.findIndex((d) => d.id === id);
  if (idx < 0) return { ok: false, error: "Dette introuvable." };
  const dette = userDettes[idx];
  const updated = [...userDettes];
  updated[idx] = { ...dette, paid };

  const existingNewOps = Array.isArray(rawBucket.newOps) ? (rawBucket.newOps as Operation[]) : [];
  let newOps = existingNewOps;

  if (paid) {
    const alreadyReimbursed = existingNewOps.some((o) => o._detteRepay === id);
    const source = existingNewOps.find((o) => o._xlink === id && (o.type === "dépense" || o.type === "virement"));
    const targetCompte = (compte || "").trim() || source?.compte;
    if (targetCompte && !ctx.baseComptes().some((c) => c.nom === targetCompte)) return { ok: false, error: "Compte de remboursement inconnu." };
    if (!alreadyReimbursed && targetCompte) {
      const now = Date.now();
      const repay: Operation = {
        date: `${String(new Date(now).getDate()).padStart(2, "0")}/${M.mm}`,
        lib: `Remboursement — ${dette.nom}`,
        type: "revenu",
        compte: targetCompte,
        cat: "Remboursement",
        montant: round(Math.abs(dette.montant)),
        note: "Remboursement d'une opération marquée « à rembourser »",
        _detteRepay: id,
        _ts: now,
        _t: new Date(now).toTimeString().slice(0, 5),
      };
      newOps = [...existingNewOps, repay];
    }
  } else {
    newOps = existingNewOps.filter((o) => o._detteRepay !== id);
  }

  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, userDettes: updated, newOps } };
}

/** Supprime une dette utilisateur de l'historique (id ≠ `seed-*`, qui reste figé) — n'annule aucune opération réelle, ne fait que retirer l'entrée de suivi. */
export function deleteUserDette(seed: SeedData, state: Record<string, unknown>, id: string): DetteMutationResult {
  if (/^seed-\d+$/.test(id)) return { ok: false, error: "Une dette du seed ne peut pas être supprimée." };
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const userDettes = Array.isArray(rawBucket.userDettes) ? (rawBucket.userDettes as UserDette[]) : [];
  if (!userDettes.some((d) => d.id === id)) return { ok: false, error: "Dette introuvable." };
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, userDettes: userDettes.filter((d) => d.id !== id) } };
}

export type CoffreMutationResult = { ok: true; cycleId: string; updatedBucket: Record<string, unknown> } | { ok: false; error: string };

/** Change l'objectif d'un coffre (id = nom interne) — même mécanisme que le web (Bucket.coffreOverrides), enfin exposé côté API. */
export function updateCoffreObjectif(seed: SeedData, state: Record<string, unknown>, id: string, objectif: number): CoffreMutationResult {
  if (!Number.isFinite(objectif) || objectif <= 0) return { ok: false, error: "Objectif invalide." };
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  if (!ctx.baseCoffres().some((c) => c.nom === id)) return { ok: false, error: "Coffre introuvable." };

  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const coffreOverrides: Bucket["coffreOverrides"] = { ...((rawBucket.coffreOverrides as Record<string, number>) ?? {}), [id]: round(objectif) };
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, coffreOverrides } };
}

/** Change le statut bloqué/accessible d'un coffre (épargne mise de côté pour une échéance/un objectif précis, pas disponible au quotidien) — même mécanisme d'override que updateCoffreObjectif(). */
export function updateCoffreBloque(seed: SeedData, state: Record<string, unknown>, id: string, bloque: boolean): CoffreMutationResult {
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  if (!ctx.baseCoffres().some((c) => c.nom === id)) return { ok: false, error: "Coffre introuvable." };

  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const coffreBloqueOverrides: Bucket["coffreBloqueOverrides"] = { ...((rawBucket.coffreBloqueOverrides as Record<string, boolean>) ?? {}), [id]: bloque };
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, coffreBloqueOverrides } };
}

/**
 * Renomme l'AFFICHAGE d'un coffre — ne touche jamais `nom` (identité stable matchée au compte lié
 * et référencée par les opérations historiques). Voir le commentaire sur `Coffre.displayNom` dans cycle.ts.
 */
export function renameCoffreDisplay(seed: SeedData, state: Record<string, unknown>, id: string, displayName: string): CoffreMutationResult {
  const trimmed = (displayName || "").trim();
  if (!trimmed) return { ok: false, error: "Nom manquant." };
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  if (!ctx.baseCoffres().some((c) => c.nom === id)) return { ok: false, error: "Coffre introuvable." };

  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const coffreDisplayNames: Bucket["coffreDisplayNames"] = { ...((rawBucket.coffreDisplayNames as Record<string, string>) ?? {}), [id]: trimmed };
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, coffreDisplayNames } };
}

/** Réordonne les coffres — `order` est la liste des id (noms internes) dans l'ordre de priorité voulu. */
export function reorderCoffres(seed: SeedData, state: Record<string, unknown>, order: string[]): CoffreMutationResult {
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  const known = new Set(ctx.baseCoffres().map((c) => c.nom));
  if (order.length === 0 || order.some((id) => !known.has(id))) return { ok: false, error: "Coffre introuvable." };

  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const coffreOrder: Record<string, number> = {};
  order.forEach((id, i) => (coffreOrder[id] = i));
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, coffreOrder } };
}

/** Supprime un coffre (soft-delete) — refusé tant qu'il reste de l'argent dedans, pour ne jamais faire disparaître un solde réel. */
export function deleteCoffre(seed: SeedData, state: Record<string, unknown>, id: string): CoffreMutationResult {
  const ctx = resolveCycleContext(seed, state);
  const { M } = ctx;
  const target = ctx.liveCoffres().find((c) => c.nom === id);
  if (!target) return { ok: false, error: "Coffre introuvable." };
  if (Math.round(target.epargne) !== 0) return { ok: false, error: "non_vide" };

  const rawBucket = (state[bucketKey(M.id)] as Record<string, unknown>) ?? {};
  const existing = Array.isArray(rawBucket.coffreDeletes) ? (rawBucket.coffreDeletes as string[]) : [];
  const coffreDeletes = Array.from(new Set([...existing, id]));
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, coffreDeletes } };
}
