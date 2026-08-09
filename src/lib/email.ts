import "server-only";

/**
 * Envoi d'e-mail via l'API REST Resend (pas de SDK, une seule requête). En attendant qu'un
 * domaine soit vérifié, l'expéditeur `onboarding@resend.dev` ne peut envoyer qu'à l'adresse
 * du compte Resend lui-même — suffisant ici puisque le destinataire (e-mail de récupération)
 * est justement le propriétaire de l'app, mono-utilisateur.
 */
export async function sendPinRecoveryEmail(to: string, code: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY manquant.");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "Cauris <onboarding@resend.dev>",
      to: [to],
      subject: "Code de récupération Cauris",
      html: `
        <div style="font-family:sans-serif;max-width:420px;margin:0 auto;padding:24px;">
          <h2 style="color:#1C2025;">Récupération de ton code PIN</h2>
          <p style="color:#3C434C;">Voici ton code de récupération, valable 10 minutes :</p>
          <p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#E2541A;text-align:center;margin:24px 0;">${code}</p>
          <p style="color:#6C737B;font-size:13px;">Si tu n'es pas à l'origine de cette demande, ignore cet e-mail — ton code PIN actuel reste inchangé.</p>
        </div>
      `,
    }),
  });
  if (!res.ok) throw new Error(`Envoi de l'e-mail échoué (${res.status}).`);
}
