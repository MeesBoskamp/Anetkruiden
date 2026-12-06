// Plaatst een bestelling voor een bezoeker, na de controle van Cloudflare Turnstile.
// Bezoekers kunnen anet_place_order niet meer rechtstreeks aanroepen; deze functie doet dat
// met de service-rol. Prijzen, voorraad en limieten bewaakt de database.
// Geheimen (Supabase-secrets): TURNSTILE_SECRET_KEY. Zonder die sleutel wordt de controle
// overgeslagen (dan gelden alleen de limieten in de database).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  let payload: {
    customer?: unknown;
    items?: unknown;
    website?: unknown;
    turnstile_token?: unknown;
  };
  try {
    const raw = await req.text();
    if (raw.length > 10_000) return reply({ error: "De gegevens zijn te lang" }, 413);
    payload = JSON.parse(raw);
  } catch {
    return reply({ error: "Ongeldige aanvraag" }, 400);
  }

  const secret = Deno.env.get("TURNSTILE_SECRET_KEY");
  if (secret) {
    const token = typeof payload.turnstile_token === "string" ? payload.turnstile_token : "";
    if (!token)
      return reply({ error: "De controle tegen spam is niet gelukt. Probeer het opnieuw." }, 400);
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    const ip =
      req.headers.get("cf-connecting-ip") ??
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (ip) form.append("remoteip", ip);
    const check = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
    })
      .then((r) => r.json())
      .catch(() => ({ success: false }));
    if (!check?.success) {
      return reply(
        {
          error: "De controle tegen spam is niet gelukt. Ververs de pagina en probeer het opnieuw.",
        },
        400,
      );
    }
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    {
      auth: { persistSession: false },
    },
  );
  const { data, error } = await db.rpc("anet_place_order", {
    customer: payload.customer ?? null,
    items: payload.items ?? null,
    website: typeof payload.website === "string" && payload.website ? payload.website : null,
  });
  if (error) {
    // Meldingen uit de database zijn al voor de klant geschreven (Nederlands).
    return reply({ error: error.message, code: error.code }, 400);
  }
  return reply(data);
});
