import "server-only";
import { generateText } from "ai";
import { AI_MODEL } from "./ai";
import { computePilot } from "./pilot";
import type { SeedData } from "./seed";

const fmtFcfa = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`;

/** Résumé en langage naturel du mois en cours de clôture — revenus/dépenses, catégories qui
 * pèsent le plus, évolution par rapport au mois précédent. Renvoie null si pas de mois actif ou
 * en cas d'échec (le résumé est un bonus, jamais un bloquant pour la clôture elle-même). */
export async function generateClotureSummary(seed: SeedData, state: Record<string, unknown>): Promise<string | null> {
  const { months } = computePilot(seed, state);
  const idx = months.findIndex((m) => m.isActive);
  if (idx < 0) return null;
  const active = months[idx];
  const prev = idx > 0 ? months[idx - 1] : null;

  const topDep = active.depCategories
    .slice(0, 5)
    .map((c) => `${c.label} (${fmtFcfa(c.value)})`)
    .join(", ");

  const prevText = prev
    ? `Mois précédent, ${prev.label} : revenus ${fmtFcfa(prev.revenu)}, dépenses ${fmtFcfa(prev.depense)}, net ${fmtFcfa(prev.net)}.`
    : "Pas de mois précédent disponible pour comparaison.";

  const prompt = `Voici le bilan du mois ${active.label}, en cours de clôture :
Revenus : ${fmtFcfa(active.revenu)}
Dépenses : ${fmtFcfa(active.depense)}
Net : ${fmtFcfa(active.net)} (taux d'épargne ${active.tauxPct}%)
Épargne du mois : ${fmtFcfa(active.epargneMois)}
Catégories de dépense les plus importantes : ${topDep || "aucune dépense catégorisée"}
${prevText}

Rédige un résumé court (3-4 phrases maximum) en français, tutoiement, ton direct. Mets en avant ce qui compte vraiment : l'évolution par rapport au mois précédent si elle est notable, la ou les catégories qui pèsent le plus, un avis bref sur la santé du mois (sain/tendu/normal). Pas de liste à puces, pas de simple reformulation des chiffres déjà donnés — un vrai résumé qui aide à comprendre le mois d'un coup d'œil.`;

  try {
    const { text } = await generateText({ model: AI_MODEL, prompt });
    return text.trim() || null;
  } catch {
    return null;
  }
}
