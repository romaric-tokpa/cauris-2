import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { bucketKey } from "@/lib/cycle";
import { reorderCoffres } from "@/lib/coffres";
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

/** Réordonne les coffres — body { order: string[] } (ids dans l'ordre de priorité voulu). */
export async function PATCH(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { order?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  if (!Array.isArray(body.order) || !body.order.every((v) => typeof v === "string")) {
    return NextResponse.json({ error: "bad_order" }, { status: 400 });
  }

  const [seed, state] = await Promise.all([getSeed(), loadState(session.userId)]);
  const result = reorderCoffres(seed as SeedData, state, body.order as string[]);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, bucketKey(result.cycleId), JSON.stringify(result.updatedBucket));
  return NextResponse.json({ ok: true, updatedAt });
}
