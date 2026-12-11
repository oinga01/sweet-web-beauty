import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import fr from "../../messages/fr.json";
import { INFO_PAGES } from "@/content/info-pages";
import { DEMO_CATALOG } from "@/lib/catalog/demo-data";
import { routing } from "@/i18n/routing";

function keys(value: unknown, prefix = ""): string[] {
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
      keys(child, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [prefix];
}

/** Top-level ICU argument names ("{count, plural, …}" → "count"), ignoring plural branch text. */
function placeholders(text: string): string[] {
  const names: string[] = [];
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      if (depth === 0) {
        const match = /^\{\s*(\w+)/.exec(text.slice(i));
        if (match) names.push(match[1]!);
      }
      depth++;
    } else if (text[i] === "}") {
      depth--;
    }
  }
  return names.sort();
}

describe("translations", () => {
  it("has exactly the same keys in French and English", () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort());
  });

  it("has no empty strings and the same placeholders in both languages", () => {
    const frFlat = new Map(keys(fr).map((k) => [k, k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], fr) as string]));
    for (const key of keys(en)) {
      const enText = key.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], en) as string;
      const frText = frFlat.get(key)!;
      expect(enText.trim(), key).not.toBe("");
      expect(frText.trim(), key).not.toBe("");
      expect(placeholders(enText), key).toEqual(placeholders(frText));
    }
  });

  it("translates every URL path segment", () => {
    for (const [internal, localized] of Object.entries(routing.pathnames)) {
      if (typeof localized === "string") continue;
      expect(localized.fr, internal).toBeTruthy();
      expect(localized.en, internal).toBeTruthy();
    }
  });

  it("has bilingual content for every information page and demo product", () => {
    for (const [id, page] of Object.entries(INFO_PAGES)) {
      expect(page.title.fr && page.title.en, id).toBeTruthy();
      for (const section of page.sections) {
        expect(section.heading.fr && section.heading.en, id).toBeTruthy();
        expect(section.paragraphs.fr.length, id).toBe(section.paragraphs.en.length);
      }
    }
    for (const product of DEMO_CATALOG.products) {
      expect(product.name.fr && product.name.en && product.description.fr && product.description.en, product.slug).toBeTruthy();
    }
  });
});
