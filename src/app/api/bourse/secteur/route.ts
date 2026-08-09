import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { setTitreSecteur } from "@/lib/bourse";
import { getAllState, getSeed, putState } from "@/lib/db";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";

async function loadState(userId: string): Promise<Record<string, unknown>> {
  const rows = await getAllState(userId);
  const state: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      state[row.key] = JSON.parse(row.value);
    } catch {
      state[row.key] = null;
    }
  }
  return state;
}

/** (Ré)assigne le secteur d'un titre — pour classer une position achetée avant l'allocation cible. */
export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { code?: unknown; secteur?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const [seed, state] = await Promise.all([getSeed(), loadState(session.userId)]);
  const result = setTitreSecteur(seed as SeedData, state, String(body.code ?? ""), String(body.secteur ?? ""));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  await putState(session.userId, "cycles", JSON.stringify(result.cycles));
  return NextResponse.json({ ok: true });
}
