import "server-only";
import { parseState, defaultCycles, type Cycles } from "./cycle";

/**
 * Catégories de dépense/revenu — la liste était figée en dur côté mobile (mobile/lib/categories.ts).
 * Elle vit maintenant ici : une base par défaut (icône + couleur soignées dès le départ) que
 * l'utilisateur peut compléter (nouvelles catégories) et recolorer/réicôner (par défaut ou
 * personnalisées), persisté dans `cycles` comme le reste (comptes, coffres...).
 */

export type CategoryType = "dépense" | "revenu";

/** Palette limitée aux couleurs déjà utilisées partout ailleurs dans l'app (fonds clairs/sombres cohérents, adaptés au thème). */
export const CATEGORY_COLORS = ["orange", "red", "green", "blue", "violet", "amber", "acier"] as const;
export type CategoryColor = (typeof CATEGORY_COLORS)[number];

export type CategoryDef = { label: string; icon: string; color: CategoryColor };

export const DEFAULT_CATEGORIES: Record<CategoryType, CategoryDef[]> = {
  "dépense": [
    { label: "Loyer", icon: "home", color: "violet" },
    { label: "Factures", icon: "file-text", color: "blue" },
    { label: "Transport", icon: "navigation", color: "orange" },
    { label: "Nourriture", icon: "coffee", color: "amber" },
    { label: "Provisions", icon: "shopping-cart", color: "green" },
    { label: "Santé", icon: "activity", color: "red" },
    { label: "Famille", icon: "users", color: "blue" },
    { label: "Copine", icon: "heart", color: "red" },
    { label: "Départ sœurs", icon: "send", color: "violet" },
    { label: "Déco", icon: "image", color: "amber" },
    { label: "Maison", icon: "tool", color: "acier" },
    { label: "Vêtements", icon: "shopping-bag", color: "violet" },
    { label: "Soins perso", icon: "droplet", color: "blue" },
    { label: "Outils/Web", icon: "cpu", color: "acier" },
    { label: "Frais", icon: "credit-card", color: "orange" },
    { label: "Prêt étudiant", icon: "book", color: "red" },
    { label: "Divers", icon: "grid", color: "acier" },
  ],
  "revenu": [
    { label: "Salaire", icon: "briefcase", color: "green" },
    { label: "Freelance", icon: "edit-3", color: "blue" },
    { label: "Remboursement", icon: "rotate-ccw", color: "violet" },
    { label: "Intérêts épargne", icon: "trending-up", color: "amber" },
    { label: "Autre", icon: "plus-circle", color: "acier" },
  ],
};

export type CategoriesResponse = { "dépense": CategoryDef[]; "revenu": CategoryDef[] };

function emptyCustom(): { "dépense": CategoryDef[]; "revenu": CategoryDef[] } {
  return { "dépense": [], "revenu": [] };
}

function applyStyle(def: CategoryDef, overrides: Record<string, { icon: string; color: string }>): CategoryDef {
  const o = overrides[def.label];
  return o ? { ...def, icon: o.icon, color: o.color as CategoryColor } : def;
}

export function computeCategories(state: Record<string, unknown>): CategoriesResponse {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const overrides = cycles.categoryStyleOverrides ?? {};
  const custom = cycles.customCategories ?? emptyCustom();
  const build = (type: CategoryType): CategoryDef[] => [
    ...DEFAULT_CATEGORIES[type].map((d) => applyStyle(d, overrides)),
    ...(custom[type] ?? []).map((d) => applyStyle(d as CategoryDef, overrides)),
  ];
  return { "dépense": build("dépense"), "revenu": build("revenu") };
}

export type CategoriesMutationResult = { ok: true; cycles: Cycles } | { ok: false; error: string };

function labelExists(state: Record<string, unknown>, type: CategoryType, label: string): boolean {
  return computeCategories(state)[type].some((c) => c.label.toLowerCase() === label.toLowerCase());
}

/** Ajoute une nouvelle catégorie personnalisée (dépense ou revenu) avec son icône et sa couleur. */
export function createCategory(
  state: Record<string, unknown>,
  input: { type: CategoryType; label: string; icon: string; color: string },
): CategoriesMutationResult {
  const label = (input.label || "").trim();
  if (!label) return { ok: false, error: "Nom de catégorie manquant." };
  if (!input.icon.trim()) return { ok: false, error: "Icône manquante." };
  if (!CATEGORY_COLORS.includes(input.color as CategoryColor)) return { ok: false, error: "Couleur invalide." };
  if (labelExists(state, input.type, label)) return { ok: false, error: "Une catégorie porte déjà ce nom." };

  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const custom = cycles.customCategories ?? emptyCustom();
  const nextCustom = { ...custom, [input.type]: [...(custom[input.type] ?? []), { label, icon: input.icon, color: input.color as CategoryColor }] };
  return { ok: true, cycles: { ...cycles, customCategories: nextCustom } };
}

/** Change l'icône et/ou la couleur d'une catégorie existante — par défaut ou personnalisée. */
export function updateCategoryStyle(
  state: Record<string, unknown>,
  input: { type: CategoryType; label: string; icon: string; color: string },
): CategoriesMutationResult {
  if (!input.icon.trim()) return { ok: false, error: "Icône manquante." };
  if (!CATEGORY_COLORS.includes(input.color as CategoryColor)) return { ok: false, error: "Couleur invalide." };
  if (!labelExists(state, input.type, input.label)) return { ok: false, error: "Catégorie introuvable." };

  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const custom = cycles.customCategories ?? emptyCustom();
  const idx = (custom[input.type] ?? []).findIndex((c) => c.label === input.label);
  if (idx >= 0) {
    const nextList = [...custom[input.type]];
    nextList[idx] = { ...nextList[idx], icon: input.icon, color: input.color as CategoryColor };
    return { ok: true, cycles: { ...cycles, customCategories: { ...custom, [input.type]: nextList } } };
  }
  const overrides = { ...(cycles.categoryStyleOverrides ?? {}), [input.label]: { icon: input.icon, color: input.color } };
  return { ok: true, cycles: { ...cycles, categoryStyleOverrides: overrides } };
}

/** Supprime une catégorie personnalisée — les catégories par défaut ne sont pas supprimables. */
export function deleteCategory(state: Record<string, unknown>, type: CategoryType, label: string): CategoriesMutationResult {
  const cycles = parseState<Cycles>(state, "cycles", defaultCycles());
  const custom = cycles.customCategories ?? emptyCustom();
  if (!(custom[type] ?? []).some((c) => c.label === label)) {
    return { ok: false, error: "Catégorie introuvable ou par défaut (non supprimable)." };
  }
  const nextList = custom[type].filter((c) => c.label !== label);
  return { ok: true, cycles: { ...cycles, customCategories: { ...custom, [type]: nextList } } };
}
