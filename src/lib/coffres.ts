import "server-only";
import type { SeedData } from "./seed";
import { bucketKey, resolveCycleContext, round, type Bucket, type UserDette } from "./cycle";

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
};

export type CoffresResponse = {
  overview: { total: number; accessible: number; bloquee: number };
  coffres: CoffreItem[];
  detteReste: number;
  dettes: DetteItem[];
  dettesNote?: string;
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

  const seedItems: DetteItem[] = seedDettes.map((d, i) => ({
    id: `seed-${i}`,
    nom: d.nom,
    montant: round(d.montant),
    retrait: d.retrait,
    echeance: d.echeance,
    paid: !!dettePaid[String(i)],
    source: "seed",
  }));
  const userItems: DetteItem[] = userDettes.map((d) => ({
    id: d.id,
    nom: d.nom,
    montant: round(d.montant),
    retrait: d.retrait,
    echeance: d.echeance,
    paid: !!d.paid,
    source: d.manual ? "manuel" : "auto",
  }));

  const allDettes = [...seedItems, ...userItems];
  const detteReste = allDettes.filter((d) => !d.paid).reduce((s, d) => s + d.montant, 0);

  return {
    overview: { total: round(total), accessible: round(accessible), bloquee: round(bloquee) },
    coffres,
    detteReste: round(detteReste),
    dettes: allDettes,
    dettesNote: ctx.M.seed ? seed.dettesNote : undefined,
  };
}

export type DetteMutationResult = { ok: true; cycleId: string; updatedBucket: Record<string, unknown> } | { ok: false; error: string };

/** Marque (ou démarque) une dette payée — id `seed-<index>` (dette du seed) ou l'id d'une dette utilisateur. */
export function setDettePaid(seed: SeedData, state: Record<string, unknown>, id: string, paid: boolean): DetteMutationResult {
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
  const updated = [...userDettes];
  updated[idx] = { ...updated[idx], paid };
  return { ok: true, cycleId: M.id, updatedBucket: { ...rawBucket, userDettes: updated } };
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
