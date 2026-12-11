import { isoToTorontoDay } from "@/lib/admin/dates";
import type { AdminPromotion, ProductOption } from "@/server/admin/data-extra";
import { CheckboxGroup, Field, SelectInput, TextInput, TwoColumns } from "./fields";
import { centsToInput } from "./labels";

// Promotion form: every field is visible; hints say which ones apply to which type.

export function PromotionFields({
  promotion,
  prefix,
  products,
  categories,
}: {
  promotion?: AdminPromotion;
  prefix: string;
  products: ProductOption[];
  categories: { id: string; name: string }[];
}) {
  const id = (name: string) => `${prefix}-${name}`;
  const today = isoToTorontoDay(new Date().toISOString());
  return (
    <div className="space-y-5">
      {promotion ? <input type="hidden" name="promotionId" value={promotion.id} /> : null}
      <TwoColumns>
        <Field label="Nom interne" htmlFor={id("name")} hint="Visible seulement dans l’administration, ex. Lancement printemps.">
          <TextInput id={id("name")} name="name" defaultValue={promotion?.name} required maxLength={120} />
        </Field>
        <Field
          label="Code de réduction"
          htmlFor={id("code")}
          hint="Vide = promotion automatique (sans code). Avec un code, la cliente le saisit dans son panier."
        >
          <TextInput
            id={id("code")}
            name="code"
            defaultValue={promotion?.code ?? ""}
            maxLength={40}
            pattern="[A-Za-z0-9_\-]{3,40}"
            className="uppercase"
            autoComplete="off"
          />
        </Field>
        <Field label="Texte affiché aux clientes (FR)" htmlFor={id("desc-fr")} hint="Ex. 10 % sur les sérums">
          <TextInput id={id("desc-fr")} name="descriptionFr" defaultValue={promotion?.descriptionFr} maxLength={300} />
        </Field>
        <Field label="Texte affiché aux clientes (EN)" htmlFor={id("desc-en")} hint="Ex. 10% off serums">
          <TextInput id={id("desc-en")} name="descriptionEn" defaultValue={promotion?.descriptionEn} maxLength={300} />
        </Field>
      </TwoColumns>

      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Type de remise" htmlFor={id("kind")}>
          <SelectInput id={id("kind")} name="kind" defaultValue={promotion?.kind ?? "percentage"}>
            <option value="percentage">Pourcentage</option>
            <option value="fixed_amount">Montant fixe</option>
            <option value="free_shipping">Livraison gratuite</option>
          </SelectInput>
        </Field>
        <Field label="Remise en %" htmlFor={id("percent")} hint="Type « Pourcentage » : 1 à 100.">
          <TextInput
            id={id("percent")}
            name="percentOff"
            inputMode="decimal"
            defaultValue={promotion?.percentOffBps ? String(promotion.percentOffBps / 100).replace(".", ",") : ""}
          />
        </Field>
        <Field label="Remise en dollars" htmlFor={id("amount")} hint="Type « Montant fixe » : un seul pays, dans sa devise.">
          <TextInput id={id("amount")} name="amountOff" inputMode="decimal" defaultValue={centsToInput(promotion?.amountOffCents)} />
        </Field>
      </div>

      <CheckboxGroup
        legend="Pays concernés"
        name="markets"
        options={[
          { value: "CA", label: "Canada (CAD)" },
          { value: "US", label: "États-Unis (USD)" },
        ]}
        selected={promotion?.markets ?? ["CA", "US"]}
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Field label="S’applique à" htmlFor={id("scope")}>
          <SelectInput id={id("scope")} name="scope" defaultValue={promotion?.scope ?? "all"}>
            <option value="all">Tout le catalogue</option>
            <option value="category">Certaines catégories</option>
            <option value="product">Certains produits</option>
          </SelectInput>
        </Field>
        <Field label="Catégories" htmlFor={id("categories")} hint="« Certaines catégories ». Ctrl/Cmd + clic pour plusieurs.">
          <SelectInput id={id("categories")} name="categoryIds" multiple defaultValue={promotion?.targetCategoryIds ?? []} className="h-36">
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field label="Produits" htmlFor={id("products")} hint="« Certains produits ». Ctrl/Cmd + clic pour plusieurs.">
          <SelectInput id={id("products")} name="productIds" multiple defaultValue={promotion?.targetProductIds ?? []} className="h-36">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SelectInput>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Début" htmlFor={id("start")} hint="Heure de Toronto, 0 h 00.">
          <TextInput id={id("start")} name="startsOn" type="date" required defaultValue={promotion ? isoToTorontoDay(promotion.startsAt) : today} />
        </Field>
        <Field label="Fin (incluse)" htmlFor={id("end")} hint="Vide = sans date de fin.">
          <TextInput id={id("end")} name="endsOn" type="date" defaultValue={promotion?.endsAt ? isoToTorontoDay(promotion.endsAt) : ""} />
        </Field>
        <Field label="Commande minimale" htmlFor={id("min")} hint="Sous-total avant taxes, ex. 50,00.">
          <TextInput id={id("min")} name="minSubtotal" inputMode="decimal" defaultValue={promotion?.minSubtotalCents ? centsToInput(promotion.minSubtotalCents) : ""} />
        </Field>
        <Field label="Utilisations maximum" htmlFor={id("limit")} hint="Vide = illimité.">
          <TextInput id={id("limit")} name="usageLimit" type="number" min={1} max={9999999} defaultValue={promotion?.usageLimit ?? ""} />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isActive" defaultChecked={promotion?.isActive ?? true} className="size-4 accent-rose-deep" />
        Promotion active (appliquée pendant ses dates)
      </label>
    </div>
  );
}
