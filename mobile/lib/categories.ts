import { apiFetch } from "./api";
import type { ThemeColors } from "./theme";

/**
 * Catégories de dépense/revenu — anciennement une liste figée en dur ici, maintenant calculée
 * côté serveur (défauts + personnalisées, avec icône/couleur — voir src/lib/categories.ts) et
 * récupérée via `/api/categories`.
 */

export type CategoryType = "dépense" | "revenu";
export type CategoryColor = "orange" | "red" | "green" | "blue" | "violet" | "amber" | "acier";
export type CategoryDef = { label: string; icon: string; color: CategoryColor };
export type CategoriesResponse = { "dépense": CategoryDef[]; "revenu": CategoryDef[] };

export async function fetchCategories(): Promise<CategoriesResponse> {
  const res = await apiFetch("/api/categories");
  return res.json();
}

/** Résout une couleur de catégorie en jetons de thème (texte/fond), pour rester adapté clair/sombre. */
export function categoryColorTokens(colors: ThemeColors, color: CategoryColor): { c: string; bg: string } {
  switch (color) {
    case "orange":
      return { c: colors.orange, bg: colors.orangeBg };
    case "red":
      return { c: colors.red, bg: colors.redBg };
    case "green":
      return { c: colors.green, bg: colors.greenBg };
    case "blue":
      return { c: colors.blue, bg: colors.blueBg };
    case "violet":
      return { c: colors.violet, bg: colors.violetBg };
    case "amber":
      return { c: colors.amber, bg: colors.amberBg };
    default:
      return { c: colors.acier, bg: colors.fillSoft };
  }
}

export const CATEGORY_COLOR_OPTIONS: CategoryColor[] = ["orange", "red", "green", "blue", "violet", "amber", "acier"];

/** Choix d'icônes proposés pour une catégorie — sélection volontairement large mais curatée (Feather). */
export const CATEGORY_ICONS = [
  "home",
  "file-text",
  "navigation",
  "coffee",
  "shopping-cart",
  "shopping-bag",
  "activity",
  "heart",
  "users",
  "send",
  "image",
  "tool",
  "droplet",
  "cpu",
  "credit-card",
  "book",
  "grid",
  "briefcase",
  "edit-3",
  "rotate-ccw",
  "trending-up",
  "plus-circle",
  "gift",
  "smartphone",
  "wifi",
  "music",
  "film",
  "star",
  "map-pin",
  "zap",
];
