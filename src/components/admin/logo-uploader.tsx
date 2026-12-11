"use client";

import { ImagePlus, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import type { AdminActionResult } from "@/server/admin/action-helpers";

const TYPES: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Uploads the store logo to Supabase Storage (bucket "brand-assets", writable
 * only by an MFA admin with settings.manage), then saves its address.
 */
export function LogoUploader({ onUploaded }: { onUploaded: (prev: AdminActionResult, formData: FormData) => Promise<AdminActionResult> }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    const extension = TYPES[file.type];
    if (!extension) return toast.error("Format non accepté : PNG, WebP ou JPEG.");
    if (file.size > MAX_BYTES) return toast.error("Logo trop lourd : 2 Mo maximum.");
    setBusy(true);
    try {
      const supabase = getSupabaseBrowserClient();
      const path = `logo/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from("brand-assets").upload(path, file, { contentType: file.type, upsert: false });
      if (error) {
        toast.error("Le téléversement a échoué (session administrateur requise).");
        return;
      }
      const formData = new FormData();
      formData.set("url", supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl);
      const result = await onUploaded({ ok: true, message: "" }, formData);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-cocoa px-5 py-2.5 text-sm font-medium text-white hover:bg-cocoa/90 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-rose-deep">
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="size-4" aria-hidden="true" />}
      {busy ? "Téléversement…" : "Choisir un logo"}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
    </label>
  );
}
