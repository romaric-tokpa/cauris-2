import { NextResponse } from "next/server";
import { getSession, USER_ID } from "@/lib/auth";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { createBackup } from "@/lib/db";
import { uploadBackupToDrive } from "@/lib/googleDrive";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Crée une sauvegarde.
 * - Cron quotidien Vercel (GET, en-tête Bearer) -> sauvegarde 'auto'.
 * - Utilisateur connecté (POST) -> sauvegarde 'manuel'.
 */
async function handle(req: Request) {
  const cron = isAuthorizedCron(req);
  const session = cron ? null : await getSession();
  if (!cron && !session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const userId = session?.userId ?? USER_ID;
  const kind = cron ? "auto" : "manuel";
  try {
    const { data, ...meta } = await createBackup(userId, kind);
    // Best-effort, mais attendu (pas fire-and-forget) : une fonction serverless peut être
    // arrêtée dès la réponse envoyée, ce qui tuerait un envoi Drive lancé sans await.
    // Un échec ici (non connecté, Drive indisponible…) ne doit jamais faire échouer la sauvegarde.
    try {
      const dateLabel = new Date(meta.created_at).toISOString().replace(/[:.]/g, "-");
      await uploadBackupToDrive(userId, `cauris-${kind}-${dateLabel}.json`, data);
    } catch {
      // ignoré : la sauvegarde Turso a réussi, c'est ce qui compte pour la restauration.
    }
    return NextResponse.json({ ok: true, backup: meta });
  } catch (e) {
    return NextResponse.json({ error: "backup_failed", detail: String((e as Error).message) }, { status: 500 });
  }
}

export const GET = handle; // cron Vercel
export const POST = handle; // bouton "Sauvegarder maintenant"
