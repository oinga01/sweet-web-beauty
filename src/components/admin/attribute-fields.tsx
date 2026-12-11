import type { AdminAttribute, AdminAttributeValue } from "@/server/admin/data-product-types";
import { CheckboxGroup, Field, SelectInput, TextInput } from "./fields";

export const ATTRIBUTE_KIND_LABELS: Record<AdminAttribute["kind"], string> = {
  text: "Texte libre",
  number: "Nombre",
  boolean: "Oui / non",
  select: "Liste (un choix)",
  multiselect: "Liste (plusieurs choix)",
};

export const REGULATORY_PROFILE_LABELS: Record<string, string> = {
  cosmetic: "Cosmétique",
  general: "Produit général",
  electrical: "Appareil électrique",
  textile: "Textile",
  food: "Alimentaire",
  other: "Autre",
};

/** Inputs for one product's characteristics, as defined by its type. */
export function ProductAttributeInputs({ attributes, values }: { attributes: AdminAttribute[]; values: Record<string, AdminAttributeValue> }) {
  if (!attributes.length) {
    return <p className="text-sm text-muted-foreground">Ce type n’a pas encore de caractéristiques (Catalogue → Types de produits).</p>;
  }
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {attributes.map((a) => {
        const value = values[a.id];
        const name = `attr:${a.id}`;
        const htmlId = `attr-${a.id}`;
        const label = `${a.labelFr}${a.required ? " (obligatoire)" : ""}`;
        switch (a.kind) {
          case "text":
            return (
              <div key={a.id} className="grid gap-4 sm:grid-cols-2 md:col-span-2">
                <Field label={`${label} — FR`} htmlFor={`${htmlId}-fr`}>
                  <TextInput id={`${htmlId}-fr`} name={`${name}:fr`} defaultValue={value?.textFr ?? ""} maxLength={500} />
                </Field>
                <Field label={`${label} — EN`} htmlFor={`${htmlId}-en`} hint="Vide = même texte qu’en français">
                  <TextInput id={`${htmlId}-en`} name={`${name}:en`} defaultValue={value?.textEn ?? ""} maxLength={500} />
                </Field>
              </div>
            );
          case "number":
            return (
              <Field key={a.id} label={a.unit ? `${label} (${a.unit})` : label} htmlFor={htmlId}>
                <TextInput id={htmlId} name={name} inputMode="decimal" defaultValue={value?.number === null || !value ? "" : String(value.number).replace(".", ",")} />
              </Field>
            );
          case "boolean":
            return (
              <Field key={a.id} label={label} htmlFor={htmlId}>
                <SelectInput id={htmlId} name={name} defaultValue={value?.boolean === null || !value ? "" : String(value.boolean)}>
                  <option value="">—</option>
                  <option value="true">Oui</option>
                  <option value="false">Non</option>
                </SelectInput>
              </Field>
            );
          case "select":
            return (
              <Field key={a.id} label={label} htmlFor={htmlId}>
                <SelectInput id={htmlId} name={name} defaultValue={value?.options[0] ?? ""}>
                  <option value="">—</option>
                  {a.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label_fr}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            );
          case "multiselect":
            return (
              <div key={a.id} className="md:col-span-2">
                <CheckboxGroup
                  legend={label}
                  name={name}
                  selected={value?.options ?? []}
                  options={a.options.map((o) => ({ value: o.value, label: o.label_fr }))}
                />
              </div>
            );
        }
      })}
    </div>
  );
}
