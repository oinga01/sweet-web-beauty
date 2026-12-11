import Link from "next/link";

// 404 for requests outside any locale (e.g. a mistyped static path).
export default function RootNotFound() {
  return (
    <html lang="fr-CA">
      <body style={{ margin: 0, fontFamily: "Georgia, serif", background: "#FFF9F5", color: "#342B2B" }}>
        <main style={{ maxWidth: 560, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <p style={{ letterSpacing: "0.3em", color: "#9E4F64", fontSize: 12 }}>404</p>
          <h1 style={{ fontWeight: 500 }}>Page introuvable · Page not found</h1>
          <p>
            <Link href="/fr" style={{ color: "#9E4F64" }}>
              Accueil
            </Link>{" "}
            ·{" "}
            <Link href="/en" style={{ color: "#9E4F64" }}>
              Home
            </Link>
          </p>
        </main>
      </body>
    </html>
  );
}
