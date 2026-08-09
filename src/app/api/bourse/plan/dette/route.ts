import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { setBourseDettePaid } from "@/lib/boursePlan";

export const dynamic = "force-dynamic";

/** Marque (ou démarque) une dette de retard du Plan Bourse comme remboursée — purement déclaratif. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { id?: unknown; paid?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const id = typeof body.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "bad_id" }, { status: 400 });

  await setBourseDettePaid(id, body.paid !== false);
  return NextResponse.json({ ok: true });
}
