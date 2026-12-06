import { createFileRoute } from "@tanstack/react-router";

// Ontvangt fouten uit de browser (zie src/lib/client-errors.ts) en schrijft ze in het logboek
// van Cloudflare Workers (Workers Logs). Geeft niets terug.
export const Route = createFileRoute("/api/fout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const text = (await request.text()).slice(0, 4000);
          const data = JSON.parse(text) as Record<string, unknown>;
          console.error(
            "[browserfout]",
            JSON.stringify({
              source: String(data["source"] ?? "").slice(0, 40),
              message: String(data["message"] ?? "").slice(0, 500),
              path: String(data["path"] ?? "").slice(0, 200),
              stack: String(data["stack"] ?? "").slice(0, 2000),
              userAgent: String(data["userAgent"] ?? "").slice(0, 200),
            }),
          );
        } catch {
          /* ongeldige melding: negeren */
        }
        return new Response(null, { status: 204 });
      },
    },
  },
});
