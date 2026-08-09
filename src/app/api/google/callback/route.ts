import { NextResponse } from "next/server";
import { USER_ID } from "@/lib/auth";
import { completeGoogleConnection, verifyOAuthState } from "@/lib/googleDrive";

export const dynamic = "force-dynamic";

/**
 * Callback OAuth Google — appelé par le navigateur de l'utilisateur, pas par l'app elle-même
 * (donc sans cookie/bearer de session Cauris). La protection vient du `state` signé émis par
 * /api/google/auth. App mono-utilisateur : pas besoin d'encoder l'utilisateur dans le state.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const error = searchParams.get("error");

  if (error || !code || !verifyOAuthState(state)) {
    return NextResponse.redirect("macaisse://sauvegardes?google=error");
  }

  try {
    await completeGoogleConnection(USER_ID, code);
    return NextResponse.redirect("macaisse://sauvegardes?google=connected");
  } catch {
    return NextResponse.redirect("macaisse://sauvegardes?google=error");
  }
}
