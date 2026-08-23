import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, putState } from "@/lib/db";
import { computeCategories, createCategory, type CategoryType } from "@/lib/categories";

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

/** Catégories de dépense/revenu (par défaut + personnalisées), avec icône et couleur. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const state = await loadState(session.userId);
  return NextResponse.json(computeCategories(state));
}

/** Crée une nouvelle catégorie personnalisée (dépense ou revenu), avec son icône et sa couleur. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { type?: unknown; label?: unknown; icon?: unknown; color?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const type = body.type === "revenu" ? "revenu" : body.type === "dépense" ? "dépense" : null;
  if (!type) return NextResponse.json({ error: "bad_type" }, { status: 400 });

  const state = await loadState(session.userId);
  const result = createCategory(state, {
    type: type as CategoryType,
    label: String(body.label ?? ""),
    icon: String(body.icon ?? ""),
    color: String(body.color ?? ""),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "cycles", JSON.stringify(result.cycles));
  return NextResponse.json({ ok: true, updatedAt });
}
