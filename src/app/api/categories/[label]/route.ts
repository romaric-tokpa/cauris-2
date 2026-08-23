import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, putState } from "@/lib/db";
import { deleteCategory, updateCategoryStyle, type CategoryType } from "@/lib/categories";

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

function parseType(v: string | null): CategoryType | null {
  return v === "revenu" ? "revenu" : v === "dépense" ? "dépense" : null;
}

/** Change l'icône et/ou la couleur d'une catégorie (par défaut ou personnalisée). */
export async function PATCH(req: Request, ctx: { params: Promise<{ label: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { label } = await ctx.params;
  let body: { type?: unknown; icon?: unknown; color?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const type = parseType(typeof body.type === "string" ? body.type : null);
  if (!type) return NextResponse.json({ error: "bad_type" }, { status: 400 });

  const state = await loadState(session.userId);
  const result = updateCategoryStyle(state, {
    type,
    label: decodeURIComponent(label),
    icon: String(body.icon ?? ""),
    color: String(body.color ?? ""),
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "cycles", JSON.stringify(result.cycles));
  return NextResponse.json({ ok: true, updatedAt });
}

/** Supprime une catégorie personnalisée (les catégories par défaut ne sont pas supprimables). */
export async function DELETE(req: Request, ctx: { params: Promise<{ label: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { label } = await ctx.params;
  const { searchParams } = new URL(req.url);
  const type = parseType(searchParams.get("type"));
  if (!type) return NextResponse.json({ error: "bad_type" }, { status: 400 });

  const state = await loadState(session.userId);
  const result = deleteCategory(state, type, decodeURIComponent(label));
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });

  const updatedAt = await putState(session.userId, "cycles", JSON.stringify(result.cycles));
  return NextResponse.json({ ok: true, updatedAt });
}
