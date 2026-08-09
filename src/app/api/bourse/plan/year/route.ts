import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { setBourseYearStatus, type BourseYearStatus } from "@/lib/boursePlan";

export const dynamic = "force-dynamic";

/** Ouvre/clôture une année du Plan Bourse — purement déclaratif, aucun impact sur comptes/opérations. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { annee?: unknown; status?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const annee = Number(body.annee);
  const status = body.status;
  if (!Number.isFinite(annee)) return NextResponse.json({ error: "bad_annee" }, { status: 400 });
  if (status !== "ouverte" && status !== "cloturee") return NextResponse.json({ error: "bad_status" }, { status: 400 });

  await setBourseYearStatus(annee, status as BourseYearStatus);
  return NextResponse.json({ ok: true });
}
