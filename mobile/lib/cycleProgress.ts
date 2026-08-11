export type CycleProgress = { daysInMonth: number; elapsedDays: number; remainingDays: number; pct: number };

/**
 * Progression du cycle actif dans son mois calendaire — le nombre de jours varie selon le mois
 * (28 à 31), donc jamais de calcul à 30 jours fixe. Se base sur des dates réelles (pas juste
 * `today.getDate()`) pour rester correct même si le cycle actif n'est pas le mois calendaire en
 * cours (cycle pas encore clôturé) : dans ce cas la progression se cale à 100%/0 jour restant.
 */
export function computeCycleProgress(year: number, mm: string, now: Date = new Date()): CycleProgress {
  const monthIndex = Number(mm) - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cycleStart = new Date(year, monthIndex, 1);
  const rawElapsed = Math.floor((now.getTime() - cycleStart.getTime()) / 86_400_000) + 1;
  const elapsedDays = Math.max(0, Math.min(daysInMonth, rawElapsed));
  const remainingDays = daysInMonth - elapsedDays;
  const pct = daysInMonth > 0 ? Math.round((elapsedDays / daysInMonth) * 100) : 0;
  return { daysInMonth, elapsedDays, remainingDays, pct };
}
