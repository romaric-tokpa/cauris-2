import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, getSeed, putState } from "@/lib/db";
import { reconcileOpeningBalances } from "@/lib/pilot";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";

/**
 * Recalcule et corrige le solde d'ouverture de chaque mois si besoin (voir reconcileOpeningBalances).
 * Idempotent — sans effet si tout est déjà cohérent, donc rejouable à tout moment sans risque.
 */
export async function POST() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const [seed, rows] = await Promise.all([getSeed(), getAllState(session.userId)]);
  const state: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      state[row.key] = JSON.parse(row.value);
    } catch {
      state[row.key] = null;
    }
  }

  const result = reconcileOpeningBalances(seed as SeedData, state);
  if (result.changedMonths.length) {
    await putState(session.userId, "cycles", JSON.stringify(result.cycles));
  }
  return NextResponse.json({ ok: true, changedMonths: result.changedMonths });
}
