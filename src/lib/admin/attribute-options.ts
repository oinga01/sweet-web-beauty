import { slugify } from "./forms";

// Choices of a "list" characteristic, edited as text in the admin:
//   matte = Mat | Matte      (code = French label | English label)
//   Satiné | Satin           (code derived from the French label: "satine")
// The code is what products store: keep it when renaming a label.

export interface AttributeOptionInput {
  value: string;
  label_fr: string;
  label_en: string;
}

export const KEY_PATTERN = /^[a-z0-9]+(_[a-z0-9]+)*$/;
const MAX_OPTIONS = 100;

/** A stable technical key from a label: "Type de cheveux" → "type_de_cheveux". */
export function attributeKey(label: string): string {
  return slugify(label).replace(/-/g, "_").slice(0, 60).replace(/_+$/g, "");
}

export function parseAttributeOptions(text: string): { options: AttributeOptionInput[]; error: string | null } {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > MAX_OPTIONS) return { options: [], error: `${MAX_OPTIONS} choix maximum.` };
  const options: AttributeOptionInput[] = [];
  for (const [i, line] of lines.entries()) {
    const equals = line.indexOf("=");
    const explicit = equals > 0 ? line.slice(0, equals).trim().toLowerCase() : "";
    const [fr = "", en = ""] = (equals > 0 ? line.slice(equals + 1) : line).split("|").map((part) => part.trim());
    const value = explicit || attributeKey(fr);
    if (!fr) return { options: [], error: `Choix ${i + 1} : libellé français manquant.` };
    if (!KEY_PATTERN.test(value) || value.length > 60) {
      return { options: [], error: `Choix ${i + 1} : code « ${value || "?"} » invalide (minuscules, chiffres et _).` };
    }
    if (fr.length > 120 || en.length > 120) return { options: [], error: `Choix ${i + 1} : libellé trop long (120 caractères).` };
    if (options.some((o) => o.value === value)) return { options: [], error: `Choix ${i + 1} : le code « ${value} » est en double.` };
    options.push({ value, label_fr: fr, label_en: en || fr });
  }
  return { options, error: null };
}

export function formatAttributeOptions(options: AttributeOptionInput[]): string {
  return options.map((o) => `${o.value} = ${o.label_fr} | ${o.label_en}`).join("\n");
}
