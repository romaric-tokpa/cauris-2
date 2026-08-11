import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getState, putState } from "@/lib/db";
import { computeRecrutements, createRecrutement, parseRecrutements, type RecrutementInput } from "@/lib/recrutements";

export const dynamic = "force-dynamic";

/** Liste des commissions de recrutement (à venir / payées) + résumé. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = await getState(session.userId, "recrutements");
  return NextResponse.json(computeRecrutements(parseRecrutements(raw)));
}

/** Crée un nouveau besoin de recrutement (client, poste, salaire brut, taux de facturation). */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: Partial<RecrutementInput>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  const raw = await getState(session.userId, "recrutements");
  const list = parseRecrutements(raw);
  const result = createRecrutement(list, {
    client: String(body.client ?? ""),
    poste: String(body.poste ?? ""),
    salaireBrut: Number(body.salaireBrut),
    tauxFacturation: Number(body.tauxFacturation),
    partPct: Number(body.partPct),
    dateSucces: String(body.dateSucces ?? ""),
    note: typeof body.note === "string" ? body.note : undefined,
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "recrutements", JSON.stringify(result.list));
  return NextResponse.json({ ok: true, updatedAt });
}
