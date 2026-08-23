import "server-only";
import { generateObject, generateText, stepCountIs, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { AI_MODEL } from "./ai";
import { computePilot, computeAnnualAnalysis } from "./pilot";
import { computeCoffres } from "./coffres";
import { computeBudget } from "./budget";
import { computePret } from "./pret";
import { computeBourse } from "./bourse";
import { computeFleetos } from "./fleetos";
import { computeRecrutements, type Recrutement } from "./recrutements";
import { resolveCycleContext, resolvedOpsForMonth, parseState, defaultCycles, round, type Cycles } from "./cycle";
import type { SeedData } from "./seed";

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatBlock =
  | { type: "text"; text: string }
  | { type: "stats"; items: { label: string; value: string; tone: "neutral" | "positive" | "negative" }[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "callout"; tone: "info" | "warning" | "success"; text: string };

const chatBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({
    type: z.literal("stats"),
    items: z
      .array(z.object({ label: z.string(), value: z.string(), tone: z.enum(["neutral", "positive", "negative"]) }))
      .min(1)
      .max(6),
  }),
  z.object({ type: z.literal("list"), ordered: z.boolean(), items: z.array(z.string()).min(1).max(8) }),
  z.object({ type: z.literal("callout"), tone: z.enum(["info", "warning", "success"]), text: z.string() }),
]);

const chatOutputSchema = z.object({ blocks: z.array(chatBlockSchema).min(1).max(10) });

const norm = (s: string) => s.trim().toLowerCase();

/** Toutes les opérations de l'historique, étiquetées par mois — pour la recherche libre. */
function allOperationsFlat(seed: SeedData, state: Record<string, unknown>) {
  const ctx = resolveCycleContext(seed, state);
  const { M, newOps } = ctx;
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const sortedMonths = [...cycles.months].sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));

  const rows: { monthLabel: string; date?: string; type: string; compte: string; compteDest?: string; cat?: string; lib?: string; montant: number }[] = [];
  for (const meta of sortedMonths) {
    const ops = meta.id === M.id ? [...ctx.archivedOps(), ...newOps] : resolvedOpsForMonth(seed, state, meta);
    for (const o of ops) {
      rows.push({ monthLabel: meta.label, date: o.date, type: o.type, compte: o.compte, compteDest: o.compteDest, cat: o.cat, lib: o.lib, montant: round(o.montant) });
    }
  }
  return rows;
}

function buildTools(seed: SeedData, state: Record<string, unknown>) {
  return {
    resumeMensuel: tool({
      description:
        "Renvoie, pour CHAQUE mois suivi, un résumé complet : revenus, dépenses, net, taux d'épargne (flux ET réel), catégories principales, et indicateurs avancés (ticket moyen, concentration des dépenses, part micro/grosses dépenses, rythme dans le mois, frais de transfert, compte le plus utilisé, plus grosse dépense). Utilise cet outil pour toute question sur un mois précis, une comparaison entre mois, ou une tendance.",
      inputSchema: z.object({}),
      execute: async () => {
        const { months } = computePilot(seed, state);
        return months.map((m) => ({
          label: m.label,
          actif: m.isActive,
          revenu: m.revenu,
          depense: m.depense,
          net: m.net,
          tauxEpargneFluxPct: m.tauxPct,
          tauxEpargneReelPct: m.epargneReelTauxPct,
          epargneMois: m.epargneMois,
          topDepenses: m.depCategories.slice(0, 6),
          topRevenus: m.revCategories.slice(0, 6),
          ticketMoyen: m.advanced.ticketMoyen,
          ticketMedian: m.advanced.ticketMedian,
          concentrationTop3Pct: m.advanced.concentrationTop3Pct,
          microPct: m.advanced.microPct,
          grosPct: m.advanced.grosPct,
          rythmeMois: m.advanced.repartitionPeriodePct,
          fraisPct: m.advanced.fraisPct,
          compteLePlusUtilise: m.advanced.compteLePlusUtilise,
          plusGrosseDepense: m.advanced.plusGrosseDepense,
          joursActifs: m.advanced.joursActifs,
        }));
      },
    }),

    bilanAnnuel: tool({
      description:
        "Renvoie le bilan complet d'une année : revenus/dépenses/net cumulés, taux d'épargne réel de l'année, catégories de dépense/revenu cumulées, meilleur/pire mois, et les mêmes indicateurs avancés que resumeMensuel mais agrégés sur toute l'année. Utilise cet outil pour toute question portant sur l'année entière plutôt qu'un mois précis (ex. \"comment s'est passée mon année\", \"mon taux d'épargne annuel\").",
      inputSchema: z.object({ annee: z.number().int().nullable().describe("Année à analyser (ex. 2026), ou null pour l'année en cours.") }),
      execute: async ({ annee }) => {
        const year = annee ?? new Date().getFullYear();
        const a = computeAnnualAnalysis(seed, state, year);
        return {
          annee: a.year,
          totals: a.totals,
          epargne: a.epargne,
          topDepenses: a.depCategories.slice(0, 8),
          topRevenus: a.revCategories.slice(0, 8),
          meilleurMois: a.bestMonth ? { label: a.bestMonth.label, net: a.bestMonth.net } : null,
          pireMois: a.worstMonth ? { label: a.worstMonth.label, net: a.worstMonth.net } : null,
          indicateursAvances: a.advanced,
          bourseAnnee: a.bourse,
        };
      },
    }),

    rechercherOperations: tool({
      description:
        "Recherche des opérations précises dans l'historique complet (tous les mois), filtrables par type, catégorie, compte, mois, ou texte libre dans le libellé. Utilise cet outil pour toute question portant sur des opérations individuelles plutôt que sur des totaux (ex. \"montre mes dépenses Transport en juillet\", \"qu'est-ce que j'ai payé chez Wave récemment\").",
      inputSchema: z.object({
        type: z.enum(["dépense", "revenu", "virement"]).nullable().describe("Filtre par type d'opération, ou null pour tous types."),
        cat: z.string().nullable().describe("Filtre par catégorie (correspondance partielle, insensible à la casse), ou null."),
        compte: z.string().nullable().describe("Filtre par nom de compte (correspondance partielle), ou null."),
        monthLabel: z.string().nullable().describe("Filtre par mois, ex. \"Juillet 2026\" (correspondance partielle), ou null pour tous les mois."),
        texte: z.string().nullable().describe("Filtre par texte libre dans le libellé (correspondance partielle), ou null."),
        limite: z.number().int().min(1).max(100).describe("Nombre maximum de résultats à renvoyer."),
      }),
      execute: async ({ type, cat, compte, monthLabel, texte, limite }) => {
        const rows = allOperationsFlat(seed, state);
        const filtered = rows.filter((r) => {
          if (type && r.type !== type) return false;
          if (cat && !norm(r.cat || "").includes(norm(cat))) return false;
          if (compte && !norm(r.compte).includes(norm(compte)) && !norm(r.compteDest || "").includes(norm(compte))) return false;
          if (monthLabel && !norm(r.monthLabel).includes(norm(monthLabel))) return false;
          if (texte && !norm(r.lib || "").includes(norm(texte))) return false;
          return true;
        });
        return { total: filtered.length, resultats: filtered.slice(0, limite) };
      },
    }),

    soldesCoffresEtDettes: tool({
      description:
        "Renvoie les soldes actuels de tous les comptes, l'état des coffres d'épargne (épargne actuelle vs objectif) et les dettes de coffre en cours (argent emprunté à un coffre, pas encore remboursé). Utilise cet outil pour toute question sur le solde disponible, le patrimoine, la progression d'un coffre, ou une dette de coffre.",
      inputSchema: z.object({}),
      execute: async () => {
        const ctx = resolveCycleContext(seed, state);
        const comptes = ctx
          .liveComptes()
          .filter((c) => c.type !== "placement")
          .map((c) => ({ nom: c.nom, solde: round(c.solde), type: c.type }));
        const c = computeCoffres(seed, state);
        return { comptes, overview: c.overview, coffres: c.coffres, detteReste: c.detteReste, dettes: c.dettes };
      },
    }),

    budget: tool({
      description: "Renvoie le budget par catégorie du mois actif : montant budgété, dépensé, pourcentage utilisé, statut (dépassé/proche/ok), et les dépenses hors budget. Utilise cet outil pour toute question sur le respect du budget.",
      inputSchema: z.object({}),
      execute: async () => {
        const b = computeBudget(seed, state);
        return { monthLabel: b.monthLabel, totals: b.totals, rows: b.rows, horsBudget: b.unbudgeted };
      },
    }),

    pretEtudiant: tool({
      description: "Renvoie l'état du prêt étudiant en cours : reste dû, montant déjà remboursé, pourcentage remboursé, échéances payées/restantes, prochaine échéance. Utilise cet outil pour toute question sur le prêt étudiant.",
      inputSchema: z.object({}),
      execute: async () => {
        const p = computePret(seed, state);
        return {
          resteDu: p.summary.resteDu,
          rembourse: p.summary.rembourse,
          pctRembourse: p.summary.pct,
          echeancesPayees: p.summary.payees,
          echeancesRestantes: p.summary.restantes,
          prochaineEcheance: p.summary.next,
        };
      },
    }),

    bourse: tool({
      description:
        "Renvoie l'état du portefeuille boursier (BRVM) : valorisation actuelle, montant investi, plus-value latente, dividendes reçus, rendement, positions détenues. Utilise cet outil pour toute question sur les investissements en bourse.",
      inputSchema: z.object({}),
      execute: async () => {
        const b = computeBourse(seed, state);
        return {
          valorisation: b.valorisation,
          investi: b.investi,
          plusValue: b.plusValue,
          plusValuePct: b.plusValuePct,
          dividendes: b.dividendes,
          rendementPct: b.rendementPct,
          positions: b.positions,
        };
      },
    }),

    fleetos: tool({
      description: "Renvoie l'état du projet FleetOS (plan d'autofinancement personnel) : épargne actuelle vs objectif, informations du plan. Utilise cet outil pour toute question sur FleetOS.",
      inputSchema: z.object({}),
      execute: async () => {
        const f = computeFleetos(seed, state);
        return { info: f.info, summary: f.summary };
      },
    }),

    commissionsRecrutement: tool({
      description:
        "Renvoie le suivi des commissions de recrutement (placements de candidats facturés au client, commission de 7,5%) : liste des commissions à venir/payées, montants, délais de paiement observés. Utilise cet outil pour toute question sur les commissions de recrutement.",
      inputSchema: z.object({}),
      execute: async () => {
        const list = Array.isArray(state.recrutements) ? (state.recrutements as Recrutement[]) : [];
        const r = computeRecrutements(list);
        return {
          summary: r.summary,
          items: r.items.map((i) => ({
            client: i.client,
            poste: i.poste,
            commission: i.commission,
            statutPaiement: i.statutPaiement,
            joursDepuisSucces: i.joursDepuisSucces,
            delaiPaiementJours: i.delaiPaiementJours,
          })),
        };
      },
    }),
  };
}

const SYSTEM_PROMPT = `Tu t'appelles Tokpa Intelligence. Tu es l'assistant financier personnel intégré à Cauris (MaCaisse), l'app de suivi de trésorerie de l'utilisateur — si on te demande ton nom ou qui tu es, réponds "Tokpa Intelligence", naturellement, sans en faire des tonnes. Tu réponds en français, en tutoyant, de façon directe, chaleureuse et naturelle — une vraie conversation, pas un robot qui traite des requêtes.

Tu as accès à l'intégralité des données financières de l'utilisateur via tes outils : opérations (recherche libre dans tout l'historique), résumé mensuel avec indicateurs avancés (ticket moyen, concentration des dépenses, rythme dans le mois, frais de transfert...), bilan annuel, soldes de comptes, coffres d'épargne et dettes de coffre, budget par catégorie, prêt étudiant, portefeuille boursier (BRVM), projet FleetOS, et commissions de recrutement. Pour une question large ("comment je m'en sors", "ma situation globale"), croise plusieurs outils plutôt que de t'arrêter au premier qui répond partiellement.

Tu n'es pas qu'un moteur de questions-réponses : tu es aussi un COACH FINANCIER. Quand c'est pertinent, va au-delà de la question posée — repère les tendances qui comptent dans les données (dérive du taux d'épargne réel, catégorie qui explose d'un mois à l'autre, dépenses trop concentrées en début de mois, dette de coffre qui traîne, frais de transfert élevés...) et propose des pistes concrètes et chiffrées, ancrées dans la situation réelle de l'utilisateur. Jamais de conseil générique ("fais un budget", "épargne 10% de tes revenus") qui ignore ses vrais chiffres.

Limite : tu n'es pas conseiller financier agréé. Sur le budget, l'épargne et les habitudes de dépense, sois un coach directif et sans détour — c'est ton terrain. Sur une recommandation d'investissement précise (acheter/vendre tel titre, changer d'allocation boursière), donne le contexte factuel disponible mais rappelle que la décision finale revient à l'utilisateur et que ça dépasse ce que tu peux trancher à sa place.

Règle absolue sur les chiffres : tu n'as AUCUNE connaissance des finances de l'utilisateur en dehors des outils fournis. Pour toute affirmation portant sur des montants, opérations, soldes ou tendances, tu DOIS appeler l'outil pertinent avant de répondre — ne jamais inventer ou estimer un chiffre. Si les outils ne permettent pas de répondre avec certitude, dis-le clairement plutôt que de deviner. Précise toujours la PÉRIODE exacte d'un montant (tel mois vs cumul de l'année) — ne mélange jamais un chiffre mensuel et un chiffre annuel dans la même affirmation sans le dire explicitement.

Pour la conversation générale (salutations, remerciements, questions sur toi-même) — pas besoin d'appeler un outil, réponds naturellement.

Tous les montants sont en francs CFA (XOF) — n'affiche JAMAIS un symbole € ou $, quelle que soit la taille du nombre. Écris "FCFA" après chaque montant.

Réponds de façon synthétique par défaut. Développe uniquement si la question appelle vraiment un vrai conseil détaillé — même là, priorise 2-4 points plutôt qu'un rapport exhaustif : c'est un chat mobile, pas un document. Texte brut — pas de markdown, une mise en forme structurée sera appliquée séparément.`;

const STRUCTURE_PROMPT = `Tu restructures une réponse déjà rédigée par Tokpa Intelligence (assistant financier de l'app Cauris) en blocs typés pour un affichage natif mobile — tu ne changes NI le sens NI les chiffres NI le ton, tu la réorganises simplement selon ce schéma. Le texte source tutoie l'utilisateur ("tu") : garde exactement ce tutoiement dans tous les blocs, ne passe jamais au vouvoiement ("vous").

- text : un paragraphe de texte normal (explication, contexte, réponse directe).
- stats : jusqu'à 6 chiffres clés à mettre en avant (les plus importants si le texte en contient plus), chacun avec un label court, une valeur déjà formatée (avec "FCFA" si c'est un montant, "%" si un pourcentage) et une tonalité ("positive" si c'est plutôt bon signe, "negative" si c'est préoccupant, "neutral" sinon).
- list : une liste de points — ordered=true pour des conseils/étapes classés par priorité, ordered=false pour une simple énumération.
- callout : UN encart pour LA seule observation qui mérite vraiment d'être isolée (une alerte à ne pas rater, un point positif marquant, ou une info clé) — tonalité "warning"/"success"/"info". Jamais plus d'un par réponse, et seulement si le texte source contient vraiment un point de ce genre.

Compose entre 1 et 4 blocs selon le contenu : un texte court et simple = UN SEUL bloc text, rien d'autre. N'extrais un bloc stats/list/callout que si le texte source contient clairement ce type de contenu (des chiffres clés à isoler, une liste de conseils, une alerte) — n'invente rien, ne déforme rien, ne complète pas avec des informations absentes du texte source. Au maximum UN bloc de chaque type (un seul stats, une seule list, un seul callout) — si plusieurs chiffres clés apparaissent à différents endroits du texte, regroupe-les tous dans le MÊME bloc stats plutôt que d'en créer plusieurs. À l'intérieur de chaque bloc : texte brut uniquement, jamais d'astérisques, de dièses, de tirets de liste ou d'émojis de structuration.`;

export async function chatReply(seed: SeedData, state: Record<string, unknown>, messages: ChatMessage[]): Promise<ChatBlock[]> {
  const modelMessages: ModelMessage[] = messages.map((m) => ({ role: m.role, content: m.content }));

  const { text } = await generateText({
    model: AI_MODEL,
    system: SYSTEM_PROMPT,
    messages: modelMessages,
    tools: buildTools(seed, state),
    stopWhen: stepCountIs(8),
  });

  const draft = text.trim();
  if (!draft) return [{ type: "text", text: "Je n'ai pas pu formuler de réponse — reformule ta question ?" }];

  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema: chatOutputSchema,
      system: STRUCTURE_PROMPT,
      prompt: draft,
    });
    return object.blocks.length ? object.blocks : [{ type: "text", text: draft }];
  } catch {
    return [{ type: "text", text: draft }];
  }
}
