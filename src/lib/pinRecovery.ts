import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { checkAttemptAllowed, forcePassword, recordAttemptResult } from "./auth";
import { getMetaValue, setMetaValue } from "./db";
import { sendPinRecoveryEmail } from "./email";

/**
 * Récupération du PIN par e-mail — app mono-utilisateur, donc pas de table dédiée : un e-mail
 * de récupération et une demande de code en cours suffisent (stockés dans `meta`, comme le hash
 * du PIN lui-même). Le code n'est jamais stocké en clair, seule sa signature HMAC l'est.
 */

const RECOVERY_EMAIL_KEY = "recovery_email";
const RESET_STATE_KEY = "pin_reset";
const RESET_LOCKOUT_KEY = "reset_lockout";
const CODE_TTL_MS = 10 * 60 * 1000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET manquant.");
  return s;
}

function signCode(code: string): string {
  return createHmac("sha256", secret()).update(code).digest("hex");
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function getRecoveryEmail(): Promise<string | null> {
  return getMetaValue(RECOVERY_EMAIL_KEY);
}

export async function setRecoveryEmail(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isValidEmail(email)) return { ok: false, error: "invalid_email" };
  await setMetaValue(RECOVERY_EMAIL_KEY, email);
  return { ok: true };
}

/** Génère un code à 6 chiffres, l'envoie par e-mail, le stocke (signé, jamais en clair) pour 10 min. */
export async function requestPinReset(): Promise<{ ok: true } | { ok: false; error: string }> {
  const email = await getRecoveryEmail();
  if (!email) return { ok: false, error: "no_recovery_email" };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await setMetaValue(RESET_STATE_KEY, JSON.stringify({ codeSig: signCode(code), expiresAt: Date.now() + CODE_TTL_MS }));

  try {
    await sendPinRecoveryEmail(email, code);
  } catch {
    return { ok: false, error: "email_failed" };
  }
  return { ok: true };
}

/** Vérifie le code (verrouillage progressif après plusieurs échecs, comme le PIN) puis force le nouveau PIN. */
export async function confirmPinReset(code: string, newPin: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await checkAttemptAllowed(RESET_LOCKOUT_KEY); // lève LoginLockedError si verrouillé

  const raw = await getMetaValue(RESET_STATE_KEY);
  if (!raw) {
    await recordAttemptResult(RESET_LOCKOUT_KEY, false);
    return { ok: false, error: "no_pending_reset" };
  }
  let state: { codeSig: string; expiresAt: number };
  try {
    state = JSON.parse(raw);
  } catch {
    return { ok: false, error: "no_pending_reset" };
  }
  if (state.expiresAt < Date.now()) {
    await recordAttemptResult(RESET_LOCKOUT_KEY, false);
    return { ok: false, error: "expired" };
  }

  const submitted = Buffer.from(signCode(code));
  const expected = Buffer.from(state.codeSig);
  const match = submitted.length === expected.length && timingSafeEqual(submitted, expected);
  await recordAttemptResult(RESET_LOCKOUT_KEY, match);
  if (!match) return { ok: false, error: "invalid_code" };

  const result = await forcePassword(newPin);
  if (!result.ok) return result;
  await setMetaValue(RESET_STATE_KEY, JSON.stringify({ codeSig: "", expiresAt: 0 })); // le code ne sert qu'une fois
  return { ok: true };
}
