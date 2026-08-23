import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { suggestCategorization } from "@/lib/aiCategorize";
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

/** Suggère catégorie + compte pour un libellé en cours de saisie, à partir de l'historique de l'utilisateur (IA). */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { type?: string; lib?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const type = body.type;
  if (type !== "dépense" && type !== "revenu") return NextResponse.json({ error: "bad_type" }, { status: 400 });
  const lib = String(body.lib ?? "");

  const [seed, state] = await Promise.all([getSeed(), loadState(session.userId)]);
  const result = await suggestCategorization(seed as SeedData, state, { type, lib });
  return NextResponse.json(result);
}
