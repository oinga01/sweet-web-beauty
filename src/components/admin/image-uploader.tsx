"use client";

import { ImagePlus, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { AdminActionResult } from "@/server/actions/admin";
import { Field, TextInput } from "./fields";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Uploads a product photo straight to Supabase Storage (bucket "product-images",
 * writable only by an MFA admin), then records it on the product.
 */
export function ImageUploader({
  productId,
  defaultAlt,
  onUploaded,
}: {
  productId: string;
  defaultAlt: { fr: string; en: string };
  onUploaded: (prev: AdminActionResult, formData: FormData) => Promise<AdminActionResult>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [altFr, setAltFr] = useState(defaultAlt.fr);
  const [altEn, setAltEn] = useState(defaultAlt.en);

  async function upload(file: File) {
    const extension = TYPES[file.type];
    if (!extension) return toast.error("Format non accepté : JPEG, PNG, WebP ou AVIF.");
    if (file.size > MAX_BYTES) return toast.error("Photo trop lourde : 5 Mo maximum.");
    setBusy(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const path = `products/${productId}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("product-images").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.error("Le téléversement a échoué (session administrateur requise).");
        return;
      }
      const url = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      const formData = new FormData();
      formData.set("productId", productId);
      formData.set("url", url);
      formData.set("altFr", altFr);
      formData.set("altEn", altEn);
      const result = await onUploaded({ ok: true, message: "" }, formData);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-dashed border-input p-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Description de la photo (FR)" htmlFor="alt-fr" hint="Lue par les lecteurs d’écran.">
          <TextInput id="alt-fr" value={altFr} onChange={(e) => setAltFr(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Description de la photo (EN)" htmlFor="alt-en">
          <TextInput id="alt-en" value={altEn} onChange={(e) => setAltEn(e.target.value)} maxLength={200} />
        </Field>
      </div>
      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-cocoa px-5 py-2.5 text-sm font-medium text-white hover:bg-cocoa/90 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-rose-deep">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-4" aria-hidden="true" />}
        {busy ? "Téléversement…" : "Ajouter une photo"}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="sr-only"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
      </label>
      <p className="text-xs text-muted-foreground">
        Photos réelles du produit vendu uniquement, dont vous détenez les droits. JPEG, PNG, WebP ou AVIF, 5 Mo maximum.
      </p>
    </div>
  );
}
