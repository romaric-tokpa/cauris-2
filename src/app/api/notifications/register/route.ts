import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { clearPushToken, getPushToken, savePushToken } from "@/lib/pushNotifications";

export const dynamic = "force-dynamic";

/** Enregistre le jeton Expo Push de l'appareil — utilisé par le cron pour toutes les notifications du système. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  let body: { token?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const token = typeof body.token === "string" ? body.token : "";
  if (!token) return NextResponse.json({ error: "bad_token" }, { status: 400 });

  await savePushToken(token);
  return NextResponse.json({ ok: true });
}

/** État courant — pour afficher le réglage "Notifications" comme activé/désactivé au chargement. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const token = await getPushToken();
  return NextResponse.json({ registered: !!token });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await clearPushToken();
  return NextResponse.json({ ok: true });
}
