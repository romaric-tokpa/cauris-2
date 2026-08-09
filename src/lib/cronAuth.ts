import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Le cron Vercel envoie `Authorization: Bearer ${CRON_SECRET}` — même garde pour toutes les routes cron. */
export function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
