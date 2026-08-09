import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { buildGoogleAuthUrl, makeOAuthState } from "@/lib/googleDrive";

export const dynamic = "force-dynamic";

/** Renvoie l'URL de consentement Google à ouvrir dans un navigateur externe (WebBrowser côté mobile). */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const url = buildGoogleAuthUrl(makeOAuthState());
    return NextResponse.json({ url });
  } catch (e) {
    return NextResponse.json({ error: "google_not_configured", detail: String((e as Error).message) }, { status: 500 });
  }
}
