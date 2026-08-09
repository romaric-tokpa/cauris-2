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

/**
 * L'ancienne version tirait la requête sans jamais lire la réponse — un ticket en erreur
 * (ex. jeton invalide, payload rejeté) passait totalement inaperçu. On logue maintenant l'erreur,
 * et on efface le jeton stocké s'il est explicitement signalé mort (DeviceNotRegistered), pour
 * qu'un prochain appel ne tente pas d'envoyer vers un jeton qui ne recevra plus jamais rien.
 */
export async function sendPushNotification(title: string, body: string, data?: Record<string, unknown>): Promise<void> {
  const token = await getPushToken();
  if (!token) return;
  try {
    // `priority: "high"` est indispensable sur Android : sans lui, FCM peut accepter le message
    // (ticket/reçu "ok") tout en le mettant en file d'attente derrière Doze/l'économie de
    // batterie — l'utilisateur ne voit jamais rien, alors que tout paraît avoir réussi côté
    // serveur. C'est ce qui expliquait les envois "ok" jamais affichés sur l'appareil.
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ to: token, title, body, data, sound: "default", priority: "high", channelId: "default" }),
    });
    const json = await res.json().catch(() => null);
    const ticket = json?.data;
    if (!res.ok || ticket?.status === "error") {
      console.error("[push] envoi refusé par Expo :", res.status, JSON.stringify(json));
      if (ticket?.details?.error === "DeviceNotRegistered") await clearPushToken();
    } else {
      // Le ticket "ok" ne confirme que la réception par Expo, pas la livraison FCM réelle — logué
      // pour pouvoir vérifier le reçu (/v2/push/getReceipts) après coup en cas de doute.
      console.log(`[push] ticket ok id=${ticket?.id} title="${title}"`);
    }
  } catch (e) {
    console.error("[push] échec réseau vers l'API Expo Push :", e);
  }
}
