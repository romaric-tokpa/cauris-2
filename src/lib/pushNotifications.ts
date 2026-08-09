import "server-only";
import { getMetaValue, setMetaValue } from "./db";

/**
 * Notifications push (Expo Push API) — app mono-utilisateur, donc un seul jeton stocké (le plus
 * récent écrase l'ancien, ex. après réinstallation). Pas de SDK : un simple POST REST suffit.
 */

const PUSH_TOKEN_META_KEY = "push_token";

export async function savePushToken(token: string): Promise<void> {
  await setMetaValue(PUSH_TOKEN_META_KEY, token);
}

export async function getPushToken(): Promise<string | null> {
  return getMetaValue(PUSH_TOKEN_META_KEY);
}

export async function clearPushToken(): Promise<void> {
  await setMetaValue(PUSH_TOKEN_META_KEY, "");
}

export async function sendPushNotification(title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const token = await getPushToken();
  if (!token) return;
  await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ to: token, title, body, data, sound: "default" }),
  });
}
