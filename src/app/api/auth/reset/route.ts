import { NextResponse } from "next/server";
import { LoginLockedError } from "@/lib/auth";
import { confirmPinReset } from "@/lib/pinRecovery";

export const dynamic = "force-dynamic";

/** Public : vérifie le code reçu par e-mail (verrouillage progressif) puis force le nouveau PIN. */
export async function POST(req: Request) {
  let body: { code?: unknown; newPin?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const newPin = typeof body.newPin === "string" ? body.newPin : "";

  try {
    const result = await confirmPinReset(code, newPin);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof LoginLockedError) {
      return NextResponse.json({ error: "locked", message: e.message }, { status: 429, headers: { "Retry-After": String(e.retryAfterSeconds) } });
    }
    throw e;
  }
}
