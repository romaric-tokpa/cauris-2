/**
 * Estimation de conversion salaire net -> brut selon la législation
 * ivoirienne : CNPS retraite salarié 6,3% (plafonnée) + barème ITS
 * (Impôt sur Traitements et Salaires) progressif à 6 tranches, appliqué
 * directement au salaire brut — la réforme de 2024 (ordonnance
 * n°2023-719 du 13/09/2023, précisée par la note DGI n°00026
 * MFB/DGI/DLCD du 03/01/2024) a supprimé l'ancien abattement forfaitaire
 * de 20% qui s'appliquait avant de calculer l'impôt.
 *
 * Hypothèse assumée : salarié célibataire sans enfant à charge, donc sans
 * réduction d'impôt pour charges de famille (RICF) — cette réduction
 * dépend de la situation personnelle du salarié recruté, inconnue ici.
 * Le brut obtenu est donc une estimation, à corriger à la main si besoin.
 */

export const CNPS_TAUX = 0.063;
export const CNPS_PLAFOND = 3_375_000;

const ITS_TRANCHES: { max: number; taux: number }[] = [
  { max: 75_000, taux: 0 },
  { max: 240_000, taux: 0.16 },
  { max: 800_000, taux: 0.21 },
  { max: 2_400_000, taux: 0.24 },
  { max: 8_000_000, taux: 0.28 },
  { max: Infinity, taux: 0.32 },
];

function round(n: number): number {
  return Math.round(n);
}

function computeITS(brut: number): number {
  let impot = 0;
  let prev = 0;
  for (const { max, taux } of ITS_TRANCHES) {
    if (brut <= prev) break;
    impot += (Math.min(brut, max) - prev) * taux;
    prev = max;
  }
  return impot;
}

export type PayrollBreakdown = { brut: number; cnps: number; its: number; net: number };

export function computeNetFromBrut(brut: number): PayrollBreakdown {
  const b = round(brut);
  const cnps = round(Math.min(b, CNPS_PLAFOND) * CNPS_TAUX);
  const its = round(computeITS(b));
  return { brut: b, cnps, its, net: b - cnps - its };
}

/** Recherche par dichotomie le brut dont le net estimé correspond à `net` — net(brut) est strictement croissant, donc l'inverse est unique. */
export function estimateBrutFromNet(net: number): number {
  if (!Number.isFinite(net) || net <= 0) return 0;
  let lo = net;
  let hi = net * 1.6;
  while (computeNetFromBrut(hi).net < net && hi < 1e9) hi *= 1.5;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (computeNetFromBrut(mid).net < net) lo = mid;
    else hi = mid;
  }
  return round(hi);
}
