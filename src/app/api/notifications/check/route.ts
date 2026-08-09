import { NextResponse } from "next/server";
import { checkUpcomingDeadline } from "@/lib/boursePlan";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { USER_ID } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { computeNotifications, getNotifiedIds, setNotifiedIds } from "@/lib/notifications";
import { sendPushNotification } from "@/lib/pushNotifications";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Cron quotidien unique pour tout le système de notifications :
 * - alertes persistantes (budget dépassé, échéance prêt, versement FleetOS, dettes coffres) —
 *   dédupliquées via `notified_ids` en meta pour ne pousser qu'une fois par condition active
 *   (un id qui redisparaît de la liste courante est retiré du set, donc rejouable s'il revient) ;
 * - rappel Plan Bourse J-1 avant l'échéance du 10 du mois (checkUpcomingDeadline), qui n'a pas
 *   besoin de dédup : la condition "demain == échéance" n'est vraie qu'un seul jour par mois.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const rows = await getAllState(USER_ID);
  const state: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      state[row.key] = JSON.parse(row.value);
    } catch {
      state[row.key] = null;
    }
  }
  const seed = (await getSeed()) as SeedData;

  const current = computeNotifications(seed, state);
  const currentIds = new Set(current.map((n) => n.id));
  const previouslyNotified = await getNotifiedIds();
  const fresh = current.filter((n) => !previouslyNotified.has(n.id));

  for (const n of fresh) {
    await sendPushNotification(n.title, n.sub);
  }
  await setNotifiedIds(currentIds);

  const upcoming = checkUpcomingDeadline(seed, state);
  if (upcoming) {
    await sendPushNotification(
      "Échéance Plan Bourse demain",
      `${upcoming.label} : il manque ${upcoming.montantManquant.toLocaleString("fr-FR")} F avant l'échéance de demain.`,
    );
  }

  return NextResponse.json({ ok: true, notified: fresh.length, bourseDeadline: !!upcoming });
}
