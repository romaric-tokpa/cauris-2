import "server-only";

/**
 * Commissions de recrutement — activité indépendante de Cauris/MaCaisse :
 * chaque entrée est un recrutement déjà réussi pour un client (on ne suit
 * pas les besoins encore en cours). L'entreprise facture 1x ou 1,5x le
 * salaire brut du poste, et une commission de 7,5% de ce montant facturé
 * revient à l'utilisateur. Les commissions sont versées avec le salaire en
 * fin de mois (donc jamais liées au journal Opérations de Cauris — juste un
 * suivi indépendant : à venir -> payée (montant reçu)).
 *
 * Stocké dans sa propre clé d'état ("recrutements", tableau JSON), en dehors
 * du mécanisme cycles/buckets mensuels — mobile uniquement pour l'instant.
 */

export const TAUX_COMMISSION = 7.5;
export const TAUX_FACTURATION_VALIDES = [1, 1.5] as const;

export type Recrutement = {
  id: string;
  client: string;
  poste: string;
  salaireBrut: number;
  tauxFacturation: number; // 1 ou 1.5
  /** Part de la commission totale (7,5%) qui revient réellement à l'utilisateur pour ce recrutement — varie selon l'accord (souvent 100%, 80%, 20%...). */
  partPct: number;
  dateSucces: string; // JJ/MM/AAAA, renseignée par l'utilisateur (recrutement déjà réussi)
  statutPaiement: "a_venir" | "payee";
  montantRecu: number;
  datePaiement?: string; // JJ/MM/AAAA, posée automatiquement au passage à payée
  note?: string;
  createdAt: number;
  updatedAt: number;
};

export type RecrutementOut = Recrutement & {
  montantFacture: number;
  /** Commission totale du deal (7,5% du montant facturé), avant application de la part de l'utilisateur. */
  commissionTotale: number;
  /** Sa part exacte = commissionTotale x partPct — c'est ce montant qui alimente les totaux "à venir" et sert de valeur par défaut au marquage "payée". */
  commission: number;
  /** Âge du recrutement depuis dateSucces (jours) — sert à mesurer depuis combien de temps une commission "à venir" reste impayée. */
  joursDepuisSucces: number | null;
  /** Délai réel entre dateSucces et datePaiement (jours) — uniquement renseigné une fois la commission payée. */
  delaiPaiementJours: number | null;
};

function round(n: number): number {
  return Math.round(n);
}

function todayFR(): string {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function parseFR(d?: string): Date | null {
  const m = d ? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d) : null;
  if (!m) return null;
  const parsed = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function daysBetween(a: Date, b: Date): number {
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86_400_000));
}

function computeOut(r: Recrutement): RecrutementOut {
  const montantFacture = round(r.salaireBrut * r.tauxFacturation);
  const commissionTotale = round((montantFacture * TAUX_COMMISSION) / 100);
  const commission = round((commissionTotale * r.partPct) / 100);
  const succes = parseFR(r.dateSucces);
  const paiement = parseFR(r.datePaiement);
  const joursDepuisSucces = succes ? daysBetween(succes, new Date()) : null;
  const delaiPaiementJours = succes && paiement ? daysBetween(succes, paiement) : null;
  return { ...r, montantFacture, commissionTotale, commission, joursDepuisSucces, delaiPaiementJours };
}

export function parseRecrutements(raw: string | null): Recrutement[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export type RecrutementsSummary = {
  aVenir: number;
  payee: number;
  totalAttendu: number;
};

export type RecrutementsResponse = { items: RecrutementOut[]; summary: RecrutementsSummary };

export function computeRecrutements(list: Recrutement[]): RecrutementsResponse {
  const items = list.map(computeOut).sort((a, b) => b.updatedAt - a.updatedAt);
  const aVenir = items.filter((r) => r.statutPaiement === "a_venir").reduce((s, r) => s + r.commission, 0);
  const payee = items.reduce((s, r) => s + (r.statutPaiement === "payee" ? r.montantRecu : 0), 0);
  const totalAttendu = items.reduce((s, r) => s + r.commission, 0);
  return {
    items,
    summary: { aVenir: round(aVenir), payee: round(payee), totalAttendu: round(totalAttendu) },
  };
}

export type RecrutementInput = {
  client: string;
  poste: string;
  salaireBrut: number;
  tauxFacturation: number;
  partPct: number;
  dateSucces: string;
  note?: string;
};

export type RecrutementMutationResult = { ok: true; list: Recrutement[] } | { ok: false; error: string };

function validPartPct(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 100;
}

/** Crée un recrutement — toujours un placement déjà réussi (pas de statut "en cours" à suivre), la commission démarre "à venir". */
export function createRecrutement(list: Recrutement[], input: RecrutementInput): RecrutementMutationResult {
  const client = (input.client || "").trim();
  const poste = (input.poste || "").trim();
  if (!client) return { ok: false, error: "Nom du client manquant." };
  if (!poste) return { ok: false, error: "Intitulé du poste manquant." };
  if (!Number.isFinite(input.salaireBrut) || input.salaireBrut <= 0) return { ok: false, error: "Salaire brut invalide." };
  if (!TAUX_FACTURATION_VALIDES.includes(input.tauxFacturation as 1 | 1.5)) return { ok: false, error: "Taux de facturation invalide." };
  if (!validPartPct(input.partPct)) return { ok: false, error: "Part sur la commission invalide (1 à 100%)." };
  if (!parseFR(input.dateSucces)) return { ok: false, error: "Date du recrutement invalide." };

  const now = Date.now();
  const rec: Recrutement = {
    id: `rec_${now}_${Math.random().toString(36).slice(2, 8)}`,
    client,
    poste,
    salaireBrut: round(input.salaireBrut),
    tauxFacturation: input.tauxFacturation,
    partPct: input.partPct,
    dateSucces: input.dateSucces,
    statutPaiement: "a_venir",
    montantRecu: 0,
    note: input.note?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, list: [...list, rec] };
}

export type RecrutementUpdate = Partial<{
  client: string;
  poste: string;
  salaireBrut: number;
  tauxFacturation: number;
  partPct: number;
  dateSucces: string;
  note: string | null;
  statutPaiement: "a_venir" | "payee";
  montantRecu: number;
}>;

export function updateRecrutement(list: Recrutement[], id: string, patch: RecrutementUpdate): RecrutementMutationResult {
  const idx = list.findIndex((r) => r.id === id);
  if (idx < 0) return { ok: false, error: "Recrutement introuvable." };
  const cur = list[idx];
  const next: Recrutement = { ...cur, updatedAt: Date.now() };

  if (patch.client !== undefined) {
    const v = patch.client.trim();
    if (!v) return { ok: false, error: "Nom du client manquant." };
    next.client = v;
  }
  if (patch.poste !== undefined) {
    const v = patch.poste.trim();
    if (!v) return { ok: false, error: "Intitulé du poste manquant." };
    next.poste = v;
  }
  if (patch.salaireBrut !== undefined) {
    if (!Number.isFinite(patch.salaireBrut) || patch.salaireBrut <= 0) return { ok: false, error: "Salaire brut invalide." };
    next.salaireBrut = round(patch.salaireBrut);
  }
  if (patch.tauxFacturation !== undefined) {
    if (!TAUX_FACTURATION_VALIDES.includes(patch.tauxFacturation as 1 | 1.5)) return { ok: false, error: "Taux de facturation invalide." };
    next.tauxFacturation = patch.tauxFacturation;
  }
  if (patch.partPct !== undefined) {
    if (!validPartPct(patch.partPct)) return { ok: false, error: "Part sur la commission invalide (1 à 100%)." };
    next.partPct = patch.partPct;
  }
  if (patch.dateSucces !== undefined) {
    if (!parseFR(patch.dateSucces)) return { ok: false, error: "Date du recrutement invalide." };
    next.dateSucces = patch.dateSucces;
  }
  if (patch.note !== undefined) next.note = patch.note?.trim() || undefined;

  // Statut de paiement : passer à "payée" pose la date + le montant reçu
  // (par défaut la commission calculée, sauf montant explicite fourni dans
  // le même appel) ; repasser à "à venir" remet le montant à 0 pour éviter
  // qu'un montant reçu obsolète traîne sur une commission non réglée.
  if (patch.statutPaiement !== undefined) {
    next.statutPaiement = patch.statutPaiement;
    if (patch.statutPaiement === "payee") {
      const { commission } = computeOut(next);
      next.montantRecu = patch.montantRecu !== undefined ? round(patch.montantRecu) : commission;
      next.datePaiement = todayFR();
    } else {
      next.montantRecu = 0;
      next.datePaiement = undefined;
    }
  } else if (patch.montantRecu !== undefined) {
    if (!Number.isFinite(patch.montantRecu) || patch.montantRecu < 0) return { ok: false, error: "Montant reçu invalide." };
    next.montantRecu = round(patch.montantRecu);
  }

  const nextList = [...list];
  nextList[idx] = next;
  return { ok: true, list: nextList };
}

export function deleteRecrutement(list: Recrutement[], id: string): RecrutementMutationResult {
  if (!list.some((r) => r.id === id)) return { ok: false, error: "Recrutement introuvable." };
  return { ok: true, list: list.filter((r) => r.id !== id) };
}
