import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getAllState, getSeed } from "@/lib/db";
import { chatReply, type ChatMessage } from "@/lib/aiChat";
import type { SeedData } from "@/lib/seed";

export const dynamic = "force-dynamic";

const MAX_MESSAGES = 20;
const MAX_CONTENT_LENGTH = 2000;

/** Chat "interroge tes finances" — répond en s'appuyant sur des outils qui lisent les vraies données de l'utilisateur. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { messages?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) return NextResponse.json({ error: "bad_messages" }, { status: 400 });

  const messages: ChatMessage[] = [];
  for (const m of body.messages.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") return NextResponse.json({ error: "bad_messages" }, { status: 400 });
    const { role, content } = m as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") return NextResponse.json({ error: "bad_messages" }, { status: 400 });
    if (typeof content !== "string" || !content.trim()) return NextResponse.json({ error: "bad_messages" }, { status: 400 });
    messages.push({ role, content: content.slice(0, MAX_CONTENT_LENGTH) });
  }
  if (messages[messages.length - 1].role !== "user") return NextResponse.json({ error: "bad_messages" }, { status: 400 });

  const [seed, rows] = await Promise.all([getSeed(), getAllState(session.userId)]);
  const state: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      state[row.key] = JSON.parse(row.value);
    } catch {
      state[row.key] = null;
    }
  }

  try {
    const blocks = await chatReply(seed as SeedData, state, messages);
    return NextResponse.json({ blocks });
  } catch {
    return NextResponse.json({ error: "ai_failed" }, { status: 502 });
  }
}
