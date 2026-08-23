import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { generateClotureSummary } from "@/lib/aiSummary";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";

/** Résumé IA du mois actif, en langage naturel — pour le formulaire de clôture. */
export async function GET() {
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

  const summary = await generateClotureSummary(seed as SeedData, state);
  return NextResponse.json({ summary });
}
