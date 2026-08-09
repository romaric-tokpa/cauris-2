import { NextResponse } from "next/server";
import { requestPinReset } from "@/lib/pinRecovery";

export const dynamic = "force-dynamic";

/** Public (l'utilisateur est verrouillé hors de l'app) : envoie un code à 6 chiffres à l'e-mail de récupération configuré. */
export async function POST() {
  const result = await requestPinReset();
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
