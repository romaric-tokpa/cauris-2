import "server-only";
import type { SeedData } from "./seed";
import { BOURSE_SAVINGS_COFFRE } from "./boursePlan";
import { computeBudget } from "./budget";
import { computeCoffres } from "./coffres";
import { computeFleetos } from "./fleetos";
import { computePret } from "./pret";
import { getMetaValue, setMetaValue } from "./db";

/**
 * Port serveur de mobile/lib/notifications.ts (fetchNotifications) — même liste, mêmes ids,
 * mais calculée directement depuis seed/state (pas d'aller-retour HTTP) pour pouvoir être
 * évaluée par le cron quotidien et transformée en vraies notifications push, en plus de
 * l'affichage in-app existant.
 */

export type NotifKind = "budget" | "pret" | "fleetos" | "dette" | "bourse";
export type Notif = { id: string; title: string; sub: string; kind: NotifKind; route: string };

function fmt(n: number): string {
  return Math.round(n).toLocaleString("fr-FR");
}

export function computeNotifications(seed: SeedData, state: Record<string, unknown>): Notif[] {
  const budget = computeBudget(seed, state);
  const coffres = computeCoffres(seed, state);
  const pret = computePret(seed, state);
  const fleetos = computeFleetos(seed, state);

  const out: Notif[] = [];

  budget.rows
    .filter((r) => r.status === "over")
    .forEach((r) =>
      out.push({
        id: `bud-${r.cat}`,
        title: `Budget ${r.cat} dépassé`,
        sub: `+${fmt(r.spent - r.budget)} F au-delà du plafond`,
        kind: "budget",
        route: "/budget",
      }),
    );

  if (pret.summary.next) {
    out.push({
      id: "pret",
      title: "Échéance prêt étudiant",
      sub: `${fmt(pret.summary.next.montant)} F à payer avant le ${pret.summary.next.date}`,
      kind: "pret",
      route: "/pret",
    });
  }

  if (fleetos.summary) {
    out.push({
      id: "fleetos",
      title: "FleetOS · versement à venir",
      sub: `${fmt(fleetos.summary.cur.epargne)} F prévus ce mois pour rester dans le plan`,
      kind: "fleetos",
      route: "/fleetos",
    });
  }

  coffres.dettes
    .filter((d) => !d.paid)
    .forEach((d) =>
      out.push({
        id: `dette-${d.id}`,
        title: `Dette · ${d.nom}`,
        sub: `${fmt(d.montant)} F à rembourser${d.echeance ? ` · échéance ${d.echeance}` : ""}`,
        kind: "dette",
        route: "/coffres",
      }),
    );

  const bourseCoffre = coffres.coffres.find((c) => c.id === BOURSE_SAVINGS_COFFRE);
  if (bourseCoffre && bourseCoffre.status === "done") {
    out.push({
      id: "bourse-coffre-plein",
      title: "Coffre Épargne Bourse plein",
      sub: `${fmt(bourseCoffre.epargne)} F disponibles — direction l'achat des actions`,
      kind: "bourse",
      route: "/boursePlan",
    });
  }

  return out;
}

const NOTIFIED_IDS_META_KEY = "notified_ids";

/** Ids déjà poussés en notification push et toujours actifs — évite de répéter la même alerte à chaque cron. */
export async function getNotifiedIds(): Promise<Set<string>> {
  const raw = await getMetaValue(NOTIFIED_IDS_META_KEY);
  if (!raw) return new Set();
  try {
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

export async function setNotifiedIds(ids: Set<string>): Promise<void> {
  await setMetaValue(NOTIFIED_IDS_META_KEY, JSON.stringify([...ids]));
}
