import "server-only";
import { generateObject } from "ai";
import { z } from "zod";
import { AI_MODEL } from "./ai";

export type ReceiptExtract = { montant: number | null; date: string | null; lib: string | null };
export type PayslipExtract = { montant: number | null; type: "brut" | "net" | null };

const receiptSchema = z.object({
  montant: z.number().nullable().describe("Montant total payé (le total final, pas un sous-total), en FCFA, nombre entier sans devise ni séparateurs."),
  date: z.string().nullable().describe("Date du reçu au format JJ/MM (jour et mois sur 2 chiffres chacun), null si absente ou illisible."),
  lib: z.string().nullable().describe("Libellé court (2 à 4 mots) décrivant l'achat : nom du commerçant ou nature de l'achat."),
});

/** Extrait montant/date/libellé d'une photo de reçu — renvoie null par champ plutôt que de deviner en cas de doute. */
export async function extractReceipt(imageBase64: string, mediaType: string): Promise<ReceiptExtract> {
  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema: receiptSchema,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Voici la photo d'un reçu ou ticket de caisse. Extrais le montant total payé, la date, et un libellé court décrivant l'achat. Si un champ est illisible ou absent du document, renvoie null pour ce champ plutôt que de deviner.",
            },
            { type: "file", data: imageBase64, mediaType },
          ],
        },
      ],
    });
    return object;
  } catch {
    return { montant: null, date: null, lib: null };
  }
}

const payslipSchema = z.object({
  montant: z.number().nullable().describe("Montant du salaire mensuel visible sur le document, en FCFA, nombre entier sans devise ni séparateurs."),
  type: z
    .enum(["brut", "net"])
    .nullable()
    .describe("Précise si le montant extrait est le salaire brut ou le salaire net / net à payer, selon ce qui est écrit sur le document. null si ambigu."),
});

/** Extrait le salaire (brut ou net, selon ce qui est indiqué) d'une photo de bulletin de salaire. */
export async function extractPayslip(imageBase64: string, mediaType: string): Promise<PayslipExtract> {
  try {
    const { object } = await generateObject({
      model: AI_MODEL,
      schema: payslipSchema,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Voici la photo d'un bulletin de salaire. Si plusieurs montants sont visibles (brut, net à payer, cotisations...), privilégie le salaire brut mensuel s'il est indiqué clairement, sinon le net à payer — et précise dans `type` lequel des deux tu as extrait. Si le document est illisible, renvoie null.",
            },
            { type: "file", data: imageBase64, mediaType },
          ],
        },
      ],
    });
    return object;
  } catch {
    return { montant: null, type: null };
  }
}
