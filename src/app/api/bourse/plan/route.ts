import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { computeBoursePlan, getBourseDettesPaid, getBourseYearStatuses } from "@/lib/boursePlan";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";

/** Plan d'investissement BRVM (2026-2065, 3 scénarios) vs valorisation réelle du portefeuille. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const rows = await getAllState(session.userId);
  const state: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      state[row.key] = JSON.parse(row.value);
    } catch {
      state[row.key] = null;
    }
  }

  const [seed, yearStatuses, dettesPaid] = await Promise.all([getSeed(), getBourseYearStatuses(), getBourseDettesPaid()]);
  return NextResponse.json(computeBoursePlan(seed as SeedData, state, yearStatuses, dettesPaid));
}
