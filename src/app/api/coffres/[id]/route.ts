import { NextResponse } from "next/server";
import { bucketKey } from "@/lib/cycle";
import { deleteCoffre, renameCoffreDisplay, updateCoffreBloque, updateCoffreObjectif } from "@/lib/coffres";
import { getAllState, getSeed, putState } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { checkAndPushNewNotifications } from "@/lib/notifications";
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

/** Change l'objectif et/ou le nom affiché d'un coffre existant. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  let body: { objectif?: unknown; displayName?: unknown; bloque?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const seed = (await getSeed()) as SeedData;
  let state = await loadState(session.userId);
  let updatedAt = 0;

  if (body.objectif !== undefined) {
    const result = updateCoffreObjectif(seed, state, id, Number(body.objectif));
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    updatedAt = await putState(session.userId, bucketKey(result.cycleId), JSON.stringify(result.updatedBucket));
    state = { ...state, [bucketKey(result.cycleId)]: result.updatedBucket };
  }

  if (typeof body.displayName === "string" && body.displayName.trim()) {
    const result = renameCoffreDisplay(seed, state, id, body.displayName);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    updatedAt = await putState(session.userId, bucketKey(result.cycleId), JSON.stringify(result.updatedBucket));
    state = { ...state, [bucketKey(result.cycleId)]: result.updatedBucket };
  }

  if (typeof body.bloque === "boolean") {
    const result = updateCoffreBloque(seed, state, id, body.bloque);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    updatedAt = await putState(session.userId, bucketKey(result.cycleId), JSON.stringify(result.updatedBucket));
    state = { ...state, [bucketKey(result.cycleId)]: result.updatedBucket };
  }

  // L'objectif d'un coffre change directement son statut "plein" (ex. Épargne Bourse) — à revérifier.
  await checkAndPushNewNotifications(seed, state);

  return NextResponse.json({ ok: true, updatedAt });
}

/** Supprime un coffre — refusé tant qu'il n'est pas vide (voir deleteCoffre()). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const [seed, state] = await Promise.all([getSeed(), loadState(session.userId)]);

  const result = deleteCoffre(seed as SeedData, state, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, bucketKey(result.cycleId), JSON.stringify(result.updatedBucket));

  state[bucketKey(result.cycleId)] = result.updatedBucket;
  await checkAndPushNewNotifications(seed as SeedData, state);

  return NextResponse.json({ ok: true, updatedAt });
}
