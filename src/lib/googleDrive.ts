import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import {
  deleteGoogleAuth,
  getGoogleAuth,
  saveGoogleAuth,
  updateGoogleAccessToken,
  updateGoogleFolderId,
} from "./db";

/**
 * Connexion Google Drive (OAuth) pour envoyer une copie de chaque sauvegarde dans un
 * dossier "Cauris" visible dans le Drive de l'utilisateur — filet de sécurité externe,
 * en plus de l'historique déjà gardé dans Turso (voir createBackup() dans db.ts).
 *
 * Scope volontairement minimal : `drive.file` (l'app ne voit que les fichiers qu'elle a
 * elle-même créés, jamais le reste du Drive) + `email`/`profile`/`openid` pour afficher
 * quel compte est connecté dans les réglages.
 */

const SCOPES = "openid email profile https://www.googleapis.com/auth/drive.file";
const FOLDER_NAME = "Cauris";

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} manquant.`);
  return v;
}

/* --------------------------------------------------------------
   state anti-CSRF : même principe que le jeton de session (auth.ts),
   signé avec SESSION_SECRET, expirant vite (le temps de l'aller-retour Google).
   -------------------------------------------------------------- */

function stateSecret(): string {
  return env("SESSION_SECRET");
}

export function makeOAuthState(): string {
  const exp = Date.now() + 10 * 60 * 1000;
  const payload = `google.${exp}`;
  const sig = createHmac("sha256", stateSecret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyOAuthState(state: string | null): boolean {
  if (!state) return false;
  const parts = state.split(".");
  if (parts.length !== 3) return false;
  const [tag, exp, sig] = parts;
  if (tag !== "google") return false;
  const expected = createHmac("sha256", stateSecret()).update(`${tag}.${exp}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return Number(exp) >= Date.now();
}

export function buildGoogleAuthUrl(state: string): string {
  const params = new URLSearchParams({
    client_id: env("GOOGLE_CLIENT_ID"),
    redirect_uri: env("GOOGLE_REDIRECT_URI"),
    response_type: "code",
    scope: SCOPES,
    access_type: "offline",
    prompt: "consent", // force un refresh_token à chaque (re)connexion
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

type TokenResponse = { access_token: string; refresh_token?: string; expires_in: number; token_type: string };

async function exchangeCodeForTokens(code: string): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      redirect_uri: env("GOOGLE_REDIRECT_URI"),
      grant_type: "authorization_code",
      code,
    }),
  });
  if (!res.ok) throw new Error(`Échange du code Google échoué (${res.status}).`);
  return res.json();
}

async function fetchGoogleEmail(accessToken: string): Promise<string> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error("Impossible de récupérer l'e-mail du compte Google.");
  const body = (await res.json()) as { email?: string };
  if (!body.email) throw new Error("Le compte Google n'a pas renvoyé d'e-mail.");
  return body.email;
}

/** Termine le flux OAuth (callback) : échange le code, récupère l'e-mail, persiste la connexion. */
export async function completeGoogleConnection(userId: string, code: string): Promise<{ email: string }> {
  const tokens = await exchangeCodeForTokens(code);
  if (!tokens.refresh_token) {
    // Ne devrait pas arriver avec prompt=consent, mais sans refresh_token la connexion
    // ne survivrait pas à l'expiration du access_token (~1h) : autant échouer clairement.
    throw new Error("Google n'a pas renvoyé de jeton de rafraîchissement — réessaie la connexion.");
  }
  const email = await fetchGoogleEmail(tokens.access_token);
  await saveGoogleAuth(userId, {
    email,
    refreshToken: tokens.refresh_token,
    accessToken: tokens.access_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
  return { email };
}

async function refreshAccessToken(userId: string, refreshToken: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("GOOGLE_CLIENT_ID"),
      client_secret: env("GOOGLE_CLIENT_SECRET"),
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Rafraîchissement du jeton Google échoué (${res.status}).`);
  const body = (await res.json()) as { access_token: string; expires_in: number };
  const expiresAt = Date.now() + body.expires_in * 1000;
  await updateGoogleAccessToken(userId, body.access_token, expiresAt);
  return body.access_token;
}

/** Access token valide, en le rafraîchissant si besoin (marge de 2 min avant expiration). */
async function ensureAccessToken(userId: string): Promise<{ accessToken: string; folderId: string | null }> {
  const auth = await getGoogleAuth(userId);
  if (!auth) throw new Error("Google Drive non connecté.");
  if (auth.accessToken && auth.expiresAt && auth.expiresAt > Date.now() + 2 * 60 * 1000) {
    return { accessToken: auth.accessToken, folderId: auth.folderId };
  }
  const accessToken = await refreshAccessToken(userId, auth.refreshToken);
  return { accessToken, folderId: auth.folderId };
}

async function findOrCreateFolder(accessToken: string): Promise<string> {
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const search = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (search.ok) {
    const body = (await search.json()) as { files?: { id: string }[] };
    if (body.files?.[0]?.id) return body.files[0].id;
  }
  const create = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  });
  if (!create.ok) throw new Error(`Création du dossier Drive "${FOLDER_NAME}" échouée (${create.status}).`);
  const created = (await create.json()) as { id: string };
  return created.id;
}

/**
 * Envoie une sauvegarde vers le dossier "Cauris" du Drive de l'utilisateur.
 * Best-effort : n'importe quelle erreur (non connecté, jeton révoqué, Drive indisponible…)
 * est renvoyée à l'appelant pour qu'il l'avale sans jamais faire échouer la sauvegarde
 * elle-même — Drive est un filet de sécurité additionnel, pas une dépendance dure.
 */
export async function uploadBackupToDrive(userId: string, filename: string, jsonData: string): Promise<void> {
  const { accessToken, folderId: cachedFolderId } = await ensureAccessToken(userId);
  const folderId = cachedFolderId ?? (await findOrCreateFolder(accessToken));
  if (!cachedFolderId) await updateGoogleFolderId(userId, folderId);

  const boundary = `cauris-${Date.now()}`;
  const metadata = JSON.stringify({ name: filename, parents: [folderId] });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${jsonData}\r\n` +
    `--${boundary}--`;

  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Envoi vers Drive échoué (${res.status}).`);
}

export async function getGoogleStatus(userId: string): Promise<{ connected: boolean; email?: string; connectedAt?: number }> {
  const auth = await getGoogleAuth(userId);
  if (!auth) return { connected: false };
  return { connected: true, email: auth.email, connectedAt: auth.connectedAt };
}

export async function disconnectGoogle(userId: string): Promise<void> {
  const auth = await getGoogleAuth(userId);
  if (auth?.refreshToken) {
    try {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(auth.refreshToken)}`, { method: "POST" });
    } catch {
      // pire cas : le jeton reste valide côté Google jusqu'à expiration naturelle, mais
      // n'est de toute façon plus utilisé par l'app une fois la ligne supprimée ci-dessous.
    }
  }
  await deleteGoogleAuth(userId);
}
