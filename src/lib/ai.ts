import "server-only";
import { mistral } from "@ai-sdk/mistral";

/**
 * Modèle par défaut pour les fonctionnalités IA de l'app (catégorisation, résumés, chat...).
 * Appel direct à l'API Mistral (MISTRAL_API_KEY) plutôt que via l'AI Gateway Vercel — celui-ci
 * exige une carte bancaire enregistrée même pour les crédits gratuits, alors que le plan gratuit
 * "Experiment" de Mistral n'en demande pas. mistral-small-latest : largement suffisant pour de la
 * classification/synthèse sur des données déjà connues, et reste dans les limites du plan gratuit.
 */
export const AI_MODEL = mistral("mistral-small-latest");
