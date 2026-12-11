// Checks the local configuration WITHOUT ever printing a secret value.
// Usage: npm run check:env            (reads .env.local)
//        npm run check:env -- <file>  (reads another env file)
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseServerEnv } from "../src/lib/env-schema.ts";

const file = process.argv[2] ?? fileURLToPath(new URL("../.env.local", import.meta.url));
if (!existsSync(file)) {
  console.error(`✗ Fichier introuvable : ${file}. Copie .env.example vers .env.local.`);
  process.exit(1);
}
process.loadEnvFile(file);
const raw = process.env;

let errors = 0;
const ok = (message: string) => console.log(`✓ ${message}`);
const warn = (message: string) => console.log(`⚠ ${message}`);
const fail = (message: string) => {
  errors += 1;
  console.log(`✗ ${message}`);
};
const value = (name: string) => raw[name]?.trim() ?? "";

// 1. Secrets must never sit in a NEXT_PUBLIC_ variable (those are sent to the browser).
for (const [name, v] of Object.entries(raw)) {
  if (!name.startsWith("NEXT_PUBLIC_") || !v) continue;
  if (/^(sk|rk)_(test|live)_|^sb_secret_|^whsec_|^re_/.test(v.trim())) {
    fail(`${name} contient une clé SECRÈTE : elle serait visible dans le navigateur. Déplace-la dans la variable serveur prévue.`);
  }
}

const env = parseServerEnv(raw);
console.log(`\nEnvironnement : ${env.appEnv} · données de démonstration : ${env.demoMode ? "oui" : "non"}`);

// 2. Supabase
console.log("\nSupabase");
const url = value("NEXT_PUBLIC_SUPABASE_URL");
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(url)?.[1];
if (!url) warn("NEXT_PUBLIC_SUPABASE_URL : vide (voir README.md, « Environment Variables »)");
else if (ref) ok(`URL du projet valide (identifiant : ${ref})`);
else fail("NEXT_PUBLIC_SUPABASE_URL : format attendu https://<identifiant>.supabase.co");

const publishable = value("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
if (!publishable) warn("Clé publishable : vide");
else if (/^sb_publishable_/.test(publishable) || /^eyJ/.test(publishable)) ok("Clé publishable : présente");
else fail("Clé publishable : format inattendu (sb_publishable_… attendu)");

const secret = value("SUPABASE_SECRET_KEY");
if (!secret) warn("Clé secrète : vide");
else if (/^sb_publishable_/.test(secret)) fail("SUPABASE_SECRET_KEY contient la clé publishable : copie la clé « Secret »");
else if (/^sb_secret_/.test(secret) || /^eyJ/.test(secret)) ok("Clé secrète : présente (valeur masquée)");
else fail("Clé secrète : format inattendu (sb_secret_… attendu)");

// 3. Stripe
console.log("\nStripe");
const stripePublic = value("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY");
if (!stripePublic) ok("Clé publishable Stripe : non nécessaire (la page de paiement est hébergée par Stripe)");
else if (/^pk_test_/.test(stripePublic)) ok("Clé publishable Stripe : mode test");
else if (/^pk_live_/.test(stripePublic)) fail("Clé publishable Stripe LIVE : interdite pour l'instant, utilise la clé pk_test_");
else fail("Clé publishable Stripe : format inattendu (pk_test_… attendu)");

const stripeSecret = value("STRIPE_SECRET_KEY");
if (!stripeSecret) warn("Clé secrète Stripe : vide (étape 2)");
else if (/^(sk|rk)_test_/.test(stripeSecret)) ok("Clé secrète Stripe : mode test (valeur masquée)");
else if (/^(sk|rk)_live_/.test(stripeSecret)) fail("Clé secrète Stripe LIVE détectée : retire-la, seules les clés de test sont autorisées");
else fail("Clé secrète Stripe : format inattendu (sk_test_… attendu)");

if (value("STRIPE_WEBHOOK_SECRET")) ok("Secret de webhook : présent (valeur masquée)");
else warn("Secret de webhook : vide (facultatif en mode test : la page de confirmation interroge Stripe ; obligatoire pour les paiements réels)");

const modeLabel = { disabled: "désactivés", test: "mode TEST", live: "RÉELS" }[env.payments.mode];
console.log(`Paiements : ${modeLabel} (PAYMENTS_MODE=${value("PAYMENTS_MODE") || "disabled"})`);
const PROBLEMS: Record<string, string> = {
  missing_stripe_secret_key: "clé secrète Stripe manquante",
  missing_stripe_webhook_secret: "les paiements réels exigent un secret de webhook",
  invalid_webhook_secret: "le secret de webhook doit commencer par whsec_",
  test_mode_requires_test_key: "le mode test exige une clé sk_test_",
  live_mode_requires_production: "les paiements réels sont refusés hors production",
  live_mode_requires_live_key: "les paiements réels exigent une clé sk_live_",
};
for (const problem of env.payments.problems) {
  warn(`Paiements désactivés par sécurité : ${PROBLEMS[problem] ?? problem}`);
}

if (env.payments.testCheckout) ok("Achats de test autorisés (TEST_CHECKOUT=on, développement uniquement)");

// 4. Server key (orders, payments, emails)
console.log("\nClé serveur Supabase");
if (env.supabase.serviceConfigured) ok("SUPABASE_SECRET_KEY : présente (valeur masquée)");
else warn("SUPABASE_SECRET_KEY : vide — nécessaire pour enregistrer commandes, paiements et courriels");

// 5. Email
console.log("\nCourriels");
const emailModes = { off: "désactivés", restricted: "destinataires autorisés seulement", live: "envoi réel" };
if (env.email.configured) ok(`Resend : configuré (${emailModes[env.email.mode]})`);
else warn("Resend : non configuré (RESEND_API_KEY et EMAIL_FROM)");
if (env.email.mode === "restricted") {
  if (env.email.allowedRecipients.length) ok(`Destinataires de test : ${env.email.allowedRecipients.length} adresse(s)`);
  else warn("EMAIL_ALLOWED_RECIPIENTS vide : aucun courriel ne partira");
}
if (env.email.supplierEmails) warn("SUPPLIER_EMAILS=on : les bons de commande peuvent être envoyés aux fournisseurs (après validation)");

console.log(errors ? `\n${errors} problème(s) à corriger.` : "\nAucun problème bloquant.");
process.exit(errors ? 1 : 0);
