import "server-only";
import { generateObject, NoObjectGeneratedError } from "ai";
import { z } from "zod";
import { AI_MODEL } from "./ai";
import { resolveCycleContext, resolvedOpsForMonth, parseState, defaultCycles, type Cycles } from "./cycle";
import { computeCategories, type CategoryType } from "./categories";
import type { SeedData } from "./seed";

export type SuggestInput = { type: CategoryType; lib: string };
export type SuggestResult = { cat: string | null; compte: string | null };

/** Échantillon d'opérations passées (libellé → catégorie/compte choisis), du mois le plus récent
 * au plus ancien, pour donner à l'IA le contexte des habitudes réelles de l'utilisateur plutôt que
 * de deviner à l'aveugle à partir du seul libellé. */
function historySamples(seed: SeedData, state: Record<string, unknown>, type: CategoryType, limit: number): { lib: string; cat: string; compte: string }[] {
  const ctx = resolveCycleContext(seed, state);
  const { M, newOps } = ctx;
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const sortedMonths = [...cycles.months].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

  const samples: { lib: string; cat: string; compte: string }[] = [];
  for (const meta of sortedMonths) {
    const ops = meta.id === M.id ? [...ctx.archivedOps(), ...newOps] : resolvedOpsForMonth(seed, state, meta);
    for (const o of ops) {
      if (o.type !== type) continue;
      const lib = (o.lib || "").trim();
      const cat = (o.cat || "").trim();
      if (!lib || !cat || cat === "Frais") continue;
      samples.push({ lib, cat, compte: o.compte });
      if (samples.length >= limit) return samples;
    }
  }
  return samples;
}

/** Suggère catégorie + compte pour un nouveau libellé d'opération, à partir de l'historique de
 * l'utilisateur. Ne devine jamais dans le vide : renvoie null/null si pas assez d'historique ou si
 * le libellé ne ressemble à rien de connu — un mauvais remplissage auto coûte plus cher qu'un champ vide. */
export async function suggestCategorization(seed: SeedData, state: Record<string, unknown>, input: SuggestInput): Promise<SuggestResult> {
  const lib = input.lib.trim();
  if (lib.length < 2) return { cat: null, compte: null };

  const categories = computeCategories(state)[input.type].map((c) => c.label);
  if (!categories.length) return { cat: null, compte: null };

  const ctx = resolveCycleContext(seed, state);
  const accounts = ctx
    .baseComptes()
    .filter((c) => c.type !== "placement")
    .map((c) => c.nom);
  if (!accounts.length) return { cat: null, compte: null };

  const samples = historySamples(seed, state, input.type, 60);
  if (samples.length < 3) return { cat: null, compte: null };

  const historyText = samples.map((s) => `"${s.lib}" → ${s.cat} / ${s.compte}`).join("\n");

  const schema = z.object({
    cat: z
      .enum(categories as [string, ...string[]])
      .nullable()
      .describe("Catégorie la plus probable parmi la liste fournie, ou null si trop incertain."),
    compte: z
      .enum(accounts as [string, ...string[]])
      .nullable()
      .describe("Compte le plus probable parmi la liste fournie, ou null si trop incertain."),
  });

  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema,
      system:
        "Tu classes une nouvelle opération financière personnelle pour un utilisateur ivoirien, à partir de son libellé et de ses habitudes passées (fournies). Réponds uniquement à partir des catégories/comptes listés — jamais d'invention. Si le libellé est trop ambigu ou ne ressemble à rien de connu dans l'historique, réponds cat:null et compte:null plutôt que de deviner au hasard.",
      prompt: `Historique récent de l'utilisateur (libellé → catégorie / compte choisis) :\n${historyText}\n\nNouveau libellé à classer : "${lib}"`,
    });
    return object;
  } catch (e) {
    if (e instanceof NoObjectGeneratedError) return { cat: null, compte: null };
    throw e;
  }
}
