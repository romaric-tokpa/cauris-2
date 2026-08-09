import Constants from "expo-constants";
import { Platform } from "react-native";
import { apiFetch } from "./api";

/**
 * Notifications push pour tout le système (budget dépassé, échéance prêt, versement FleetOS,
 * dettes coffres, rappel Plan Bourse J-1) — demande la permission, récupère le jeton Expo Push
 * et l'enregistre côté serveur, qui l'utilise depuis un cron quotidien (voir
 * /api/notifications/check). App mono-utilisateur : un seul jeton stocké.
 *
 * `expo-notifications` est importé dynamiquement (pas en haut de fichier) : sur Expo Go, le
 * module lève une erreur dès son évaluation pour les push distants (retirés d'Expo Go depuis le
 * SDK 53) — un import statique ferait planter tout écran qui importe ce fichier, même sans
 * jamais toucher au bouton. Un import dynamique confine l'échec à l'appel de cette fonction.
 */
export async function registerForPushNotifications(): Promise<"granted" | "denied" | "unsupported" | "misconfigured" | "error"> {
  let Notifications: typeof import("expo-notifications");
  try {
    Notifications = await import("expo-notifications");
  } catch {
    return "unsupported"; // Expo Go (SDK 53+) : les push distantes n'y sont plus disponibles, il faut un build de développement.
  }

  if (Platform.OS === "android") {
    try {
      // MAX (pas DEFAULT) : avec DEFAULT, Android/Doze peut retenir la notification en arrière-plan
      // même quand FCM confirme la livraison côté serveur — voir la priorité "high" côté
      // src/lib/pushNotifications.ts, qui doit correspondre à ce niveau pour être vraiment prise
      // en compte.
      await Notifications.setNotificationChannelAsync("default", {
        name: "Rappels Cauris",
        importance: Notifications.AndroidImportance.MAX,
      });
    } catch (e) {
      console.warn("[push] setNotificationChannelAsync a échoué (non bloquant) :", e);
    }
  }

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== "granted") return "denied";

  // Distinct du bloc précédent : une fois qu'on est dans un vrai build (import réussi) et la
  // permission accordée, un échec ici n'a plus rien à voir avec Expo Go — le cas le plus probable
  // sur Android SDK 53+ est l'absence de projet Firebase/FCM (google-services.json), désormais
  // obligatoire même en build autonome. On le distingue de "unsupported" pour ne pas induire en
  // erreur, et on logue la cause réelle pour le débogage.
  const projectId = Constants.expoConfig?.extra?.eas?.projectId;
  try {
    const tokenResponse = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const res = await apiFetch("/api/notifications/register", { method: "POST", body: JSON.stringify({ token: tokenResponse.data }) });
    return res.ok ? "granted" : "error";
  } catch (e) {
    console.warn("[push] getExpoPushTokenAsync a échoué :", e);
    return "misconfigured";
  }
}

/** Coupe les notifications push : le jeton est effacé côté serveur, le cron ne poussera plus rien. */
export async function unregisterPushNotifications(): Promise<boolean> {
  const res = await apiFetch("/api/notifications/register", { method: "DELETE" });
  return res.ok;
}

/** État courant côté serveur — pour afficher le réglage comme activé/désactivé au chargement de l'écran. */
export async function fetchPushRegistrationStatus(): Promise<boolean> {
  try {
    const res = await apiFetch("/api/notifications/register");
    if (!res.ok) return false;
    const data = await res.json();
    return !!data.registered;
  } catch {
    return false;
  }
}

/**
 * Pastille du nombre de notifications sur l'icône de l'app — posée par l'appareil lui-même, pas
 * par le serveur : le compte "non lu" dépend de `notificationsRead.ts` (AsyncStorage, par
 * appareil), que le serveur ne connaît pas. À appeler à chaque fois que ce compte change (voir
 * Accueil). Échec silencieux volontaire (Expo Go, permission refusée…) : la pastille est du
 * confort visuel, jamais bloquant.
 */
export async function setBadgeCount(count: number): Promise<void> {
  try {
    const Notifications = await import("expo-notifications");
    await Notifications.setBadgeCountAsync(count);
  } catch {
    // ignoré — Expo Go, permission refusée, ou plateforme sans support de badge.
  }
}

/**
 * Sans ceci, expo-notifications n'affiche RIEN quand un push arrive pendant que l'app est ouverte
 * au premier plan — c'était la vraie cause des tests "envoyé avec succès côté serveur, jamais vu
 * sur le téléphone" : l'utilisateur était justement dans l'app pour ajouter l'opération qui
 * déclenchait l'alerte. À appeler une seule fois, tôt (voir _layout.tsx).
 */
export async function configureForegroundNotifications(): Promise<void> {
  try {
    const Notifications = await import("expo-notifications");
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  } catch {
    // ignoré — Expo Go : pas de push distant de toute façon.
  }
}
