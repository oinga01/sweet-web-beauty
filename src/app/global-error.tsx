"use client";

// Last-resort error screen (the root layout itself failed). Bilingual, no dependencies.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="fr-CA">
      <body style={{ margin: 0, fontFamily: "Georgia, serif", background: "#FFF9F5", color: "#342B2B" }}>
        <main style={{ maxWidth: 560, margin: "15vh auto", padding: 24, textAlign: "center" }}>
          <p style={{ letterSpacing: "0.3em", color: "#9E4F64", fontSize: 12 }}>500</p>
          <h1 style={{ fontWeight: 500 }}>Une erreur est survenue · Something went wrong</h1>
          <p>Veuillez réessayer dans un instant. · Please try again in a moment.</p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: 16, padding: "12px 24px", borderRadius: 999, border: 0, background: "#342B2B", color: "#fff" }}
          >
            Réessayer · Try again
          </button>
        </main>
      </body>
    </html>
  );
}
