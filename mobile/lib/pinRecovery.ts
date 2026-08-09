import { apiFetch } from "./api";

export async function fetchRecoveryEmail(): Promise<string | null> {
  const res = await apiFetch("/api/auth/recovery-email");
  if (!res.ok) return null;
  const body = (await res.json()) as { email: string | null };
  return body.email;
}

export async function saveRecoveryEmail(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await apiFetch("/api/auth/recovery-email", { method: "POST", body: JSON.stringify({ email }) });
  if (res.ok) return { ok: true };
  const body = await res.json().catch(() => ({}));
  return { ok: false, error: typeof body.error === "string" ? body.error : "unknown" };
}
