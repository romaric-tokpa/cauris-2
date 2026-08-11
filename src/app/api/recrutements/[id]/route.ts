import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getState, putState } from "@/lib/db";
import { deleteRecrutement, parseRecrutements, updateRecrutement, type RecrutementUpdate } from "@/lib/recrutements";

export const dynamic = "force-dynamic";

/** Met à jour un recrutement : champs (client/poste/salaire/taux/date), ou statut de paiement + montant reçu. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  let body: RecrutementUpdate;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const raw = await getState(session.userId, "recrutements");
  const list = parseRecrutements(raw);
  const result = updateRecrutement(list, id, body);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "recrutements", JSON.stringify(result.list));
  return NextResponse.json({ ok: true, updatedAt });
}

/** Supprime un recrutement. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id } = await ctx.params;
  const raw = await getState(session.userId, "recrutements");
  const list = parseRecrutements(raw);
  const result = deleteRecrutement(list, id);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "recrutements", JSON.stringify(result.list));
  return NextResponse.json({ ok: true, updatedAt });
}
