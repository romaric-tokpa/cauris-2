import * as WebBrowser from "expo-web-browser";
import { apiFetch } from "./api";

export type GoogleStatus = { connected: boolean; email?: string };

export async function fetchGoogleStatus(): Promise<GoogleStatus> {
  const res = await apiFetch("/api/google/status");
  if (!res.ok) return { connected: false };
  return res.json();
}

export type ConnectResult = "connected" | "cancelled" | "error";

/** Ouvre l'écran de consentement Google dans un navigateur externe, jusqu'à ce que le callback serveur redirige vers l'app. */
export async function connectGoogleDrive(): Promise<ConnectResult> {
  const res = await apiFetch("/api/google/auth");
  if (!res.ok) return "error";
  const { url } = (await res.json()) as { url: string };
  const result = await WebBrowser.openAuthSessionAsync(url, "macaisse://sauvegardes");
  if (result.type === "success") {
    return result.url.includes("google=connected") ? "connected" : "error";
  }
  if (result.type === "cancel" || result.type === "dismiss") return "cancelled";
  return "error";
}

export async function disconnectGoogleDrive(): Promise<void> {
  const res = await apiFetch("/api/google/disconnect", { method: "POST" });
  if (!res.ok) throw new Error("Déconnexion impossible.");
}
