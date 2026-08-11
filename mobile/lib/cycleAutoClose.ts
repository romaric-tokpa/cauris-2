import { apiFetch } from "./api";

/** Garde-fou : même si l'app n'a pas été ouverte depuis des mois, on ne boucle jamais indéfiniment. */
const MAX_ITER = 24;

function isBehind(year: number, mm: string, now: Date): boolean {
  return year < now.getFullYear() || (year === now.getFullYear() && Number(mm) < now.getMonth() + 1);
}

/**
 * Clôture automatiquement le cycle actif dès qu'on entre dans un nouveau mois calendaire — sans
 * action de l'utilisateur, contrairement à l'ancien bouton "Clôturer le mois" (retiré de la page
 * Plus, remplacé par le formulaire de clôture manuel sur la page d'accueil). `closeActiveCycle`
 * côté serveur n'avance que d'un mois à la fois, donc on boucle tant que le cycle actif reste
 * derrière la date du jour (ex. app pas ouverte depuis plusieurs mois).
 */
export async function autoCloseCycles<T extends { year: number; mm: string }>(dashboard: T, fetchDashboard: () => Promise<T>): Promise<T> {
  let d = dashboard;
  let i = 0;
  const now = new Date();
  while (isBehind(d.year, d.mm, now) && i < MAX_ITER) {
    const res = await apiFetch("/api/pilot/close", { method: "POST" });
    if (!res.ok) break;
    d = await fetchDashboard();
    i++;
  }
  return d;
}
