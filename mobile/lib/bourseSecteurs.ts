/** Allocation cible du Plan Bourse — miroir de BOURSE_ALLOCATIONS (src/lib/boursePlan.ts), importé de "BRVM_Simulation_v4". */
export const BOURSE_SECTEURS: { secteur: string; titreSuggere: string }[] = [
  { secteur: "Télécoms", titreSuggere: "SNTS" },
  { secteur: "Banques/Finance", titreSuggere: "BOAC" },
  { secteur: "Agro-industrie", titreSuggere: "SPHC" },
  { secteur: "Énergie/Distribution", titreSuggere: "TTLC" },
  { secteur: "Industrie/Conso/Autre", titreSuggere: "SEMC" },
];

/** Secteur suggéré par défaut si le code saisi correspond à la piste de la simulation — reste éditable. */
export function suggestSecteur(code: string): string | undefined {
  const c = code.trim().toUpperCase();
  return BOURSE_SECTEURS.find((s) => s.titreSuggere === c)?.secteur;
}
