"use client";

import { CheckCircle2, CircleAlert, FileDown, FileUp, Loader2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PRODUCT_CSV_COLUMNS } from "@/lib/admin/product-import";
import { importProducts, type ImportReport } from "@/server/actions/admin-catalog";

const initial: ImportReport = { ok: false, message: "", errors: [], summary: null, imported: false };
const MAX_BYTES = 900_000;

const EXAMPLE = [
  "creme-hydratante-exemple",
  "Crème hydratante (exemple)",
  "Moisturizing cream (example)",
  "nom-de-la-marque",
  "soins-visage",
  "Crème légère pour le visage.",
  "Light face cream.",
  "",
  "",
  "Appliquer matin et soir.",
  "Apply morning and evening.",
  "Usage externe uniquement.",
  "For external use only.",
  "CA",
  "Aqua|Glycerin|Squalane",
  "EX-CREME-50",
  "50 ml",
  "50 ml",
  "50",
  "ml",
  "120",
  "disponible",
  "34,00",
  "26,00",
  "skincare",
];

function downloadTemplate() {
  const quote = (value: string) => (/[;"\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const csv = `﻿${PRODUCT_CSV_COLUMNS.join(";")}\r\n${EXAMPLE.map(quote).join(";")}\r\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "modele-import-produits.csv";
  link.click();
  URL.revokeObjectURL(url);
}

/** Two steps: check the file (nothing written), then import it as drafts. */
export function ProductImport() {
  const [report, formAction] = useActionState(importProducts, initial);
  const [pending, startTransition] = useTransition();
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [checkedName, setCheckedName] = useState<string | null>(null);

  function run(mode: "check" | "import") {
    if (!file) return;
    const formData = new FormData();
    formData.set("csv", file.text);
    formData.set("mode", mode);
    if (mode === "check") setCheckedName(file.name);
    startTransition(() => formAction(formData));
  }

  const canImport = Boolean(file && report.ok && !report.imported && checkedName === file.name && !pending);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-input bg-white px-5 py-2.5 text-sm font-medium text-cocoa hover:bg-blush/60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-rose-deep">
          <FileUp className="size-4" aria-hidden="true" />
          {file ? file.name : "Choisir un fichier CSV"}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (event) => {
              const chosen = event.target.files?.[0];
              setFileError(null);
              setCheckedName(null);
              if (!chosen) return setFile(null);
              if (chosen.size > MAX_BYTES) {
                setFile(null);
                return setFileError("Fichier trop volumineux (900 Ko maximum) : découpez-le en plusieurs fichiers.");
              }
              setFile({ name: chosen.name, text: await chosen.text() });
            }}
          />
        </label>
        <Button type="button" variant="outline" onClick={() => run("check")} disabled={!file || pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          1. Vérifier le fichier
        </Button>
        <Button type="button" onClick={() => run("import")} disabled={!canImport}>
          2. Importer
        </Button>
        <button type="button" onClick={downloadTemplate} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <FileDown aria-hidden="true" /> Télécharger le modèle
        </button>
      </div>

      {fileError ? (
        <p role="alert" className="flex items-center gap-1.5 text-sm text-destructive">
          <CircleAlert className="size-4" aria-hidden="true" /> {fileError}
        </p>
      ) : null}

      {report.message && !pending ? (
        <div
          role={report.ok ? "status" : "alert"}
          className={report.ok ? "rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-950" : "rounded-2xl bg-red-50 p-4 text-sm text-red-950"}
        >
          <p className="flex items-center gap-2 font-medium">
            {report.ok ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <CircleAlert className="size-4" aria-hidden="true" />}
            {report.message}
          </p>
          {report.summary ? (
            <p className="mt-2">
              {report.summary.lines} ligne(s) lue(s) : {report.summary.productsToCreate} produit(s) à créer, {report.summary.productsToUpdate} à mettre à jour,{" "}
              {report.summary.formats} format(s).
            </p>
          ) : null}
          {report.errors.length ? (
            <ul className="mt-3 max-h-72 list-disc space-y-1 overflow-y-auto pl-5">
              {report.errors.slice(0, 200).map((error, i) => (
                <li key={`${error.line}-${i}`}>
                  Ligne {error.line} : {error.message}
                </li>
              ))}
              {report.errors.length > 200 ? <li>… et {report.errors.length - 200} autre(s) erreur(s).</li> : null}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
