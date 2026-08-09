import { NextResponse } from "next/server";
import { checkUpcomingDeadline } from "@/lib/boursePlan";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { USER_ID } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { checkAndPushNewNotifications } from "@/lib/notifications";
import { sendPushNotification } from "@/lib/pushNotifications";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Cron quotidien — filet de sécurité pour tout le système de notifications (les écritures qui
 * peuvent déclencher une alerte appellent déjà checkAndPushNewNotifications() immédiatement, voir
 * /api/operations, /api/bourse/trade, /api/coffres/dettes/[id], /api/pret). Ce cron rattrape les
 * conditions qui évoluent sans écriture (ex. une échéance qui devient en retard avec le temps qui
 * passe) et sert de garde-fou si un appel immédiat a échoué. Gère aussi le rappel Plan Bourse J-1
 * avant l'échéance du 10 du mois (checkUpcomingDeadline), qui n'a pas besoin de dédup : la
 * condition "demain == échéance" n'est vraie qu'un seul jour par mois.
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

  await checkAndPushNewNotifications(seed, state);

  const upcoming = checkUpcomingDeadline(seed, state);
  if (upcoming) {
    await sendPushNotification(
      "Échéance Plan Bourse demain",
      `${upcoming.label} : il manque ${upcoming.montantManquant.toLocaleString("fr-FR")} F avant l'échéance de demain.`,
    );
  }

  return NextResponse.json({ ok: true, bourseDeadline: !!upcoming });
}
