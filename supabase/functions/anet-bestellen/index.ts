// Plaatst bestellingen voor bezoekers en verwerkt Mollie-statussen in de bestaande administratie.
// Bezoekers kunnen anet_place_order niet rechtstreeks aanroepen; deze functie doet dat met de
// service-rol. Prijzen, voorraad en limieten bewaakt de database.
// Geheimen (Supabase-secrets): TURNSTILE_SECRET_KEY en SUPABASE_SERVICE_ROLE_KEY.
// Mollie-sleutels staan uitsluitend in de serveromgeving van de website, nooit in frontendcode.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import {
  isMolliePaymentId,
  isMolliePaymentStatus,
  MOLLIE_TEST_MODE,
  mollieAmountToCents,
  orderStatusForMollie,
  type AnetOrderStatus,
  type MolliePaymentStatus,
} from "./mollie.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

// Testfase: een vaste, openbare statusbrug op de stabile preview. Live betalingen staan uit.
const MOLLIE_VERIFY_URL =
  "https://project--910e06c7-cdd2-463a-9cad-82b49afb1d34-dev.lovable.app/api/public/mollie-status";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

type Payload = {
  action?: unknown;
  token?: unknown;
  paymentId?: unknown;
  customer?: unknown;
  items?: unknown;
  website?: unknown;
  turnstile_token?: unknown;
};

type Db = SupabaseClient<any>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  let payload: Payload;
  try {
    const raw = await req.text();
    if (raw.length > 10_000) return reply({ error: "De gegevens zijn te lang" }, 413);
    payload = JSON.parse(raw);
  } catch {
    return reply({ error: "Ongeldige aanvraag" }, 400);
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Mollie-acties gebruiken geen Turnstile: ze wijzigen alleen op basis van een geheim
  // besteltoken of een bij Mollie zelf opgehaalde, gecontroleerde betaling.
  if (typeof payload.action === "string") {
    switch (payload.action) {
      case "mollie-start":
        return startMollie(db, payload.token);
      case "mollie-sync":
        return syncMollie(db, payload.paymentId);
      case "mollie-cancel":
        return cancelMollie(db, payload.token);
      case "mollie-order-info":
        return mollieOrderInfo(db, payload.token);
      default:
        return reply({ error: "Onbekende actie" }, 400);
    }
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

function validToken(token: unknown): token is string {
  return typeof token === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token);
}

async function startMollie(db: Db, token: unknown) {
  if (!MOLLIE_TEST_MODE) return reply({ error: "Live betalingen zijn nog niet geactiveerd" }, 403);
  if (!validToken(token)) return reply({ error: "Ongeldige bestelcode" }, 400);
  const { data: order, error } = await db
    .from("anet_orders")
    .select("id, order_number, status, total_cents, payment_provider, payment_id")
    .eq("access_token", token)
    .maybeSingle();
  if (error) return reply({ error: error.message }, 400);
  if (!order) return reply({ error: "Bestelling niet gevonden" }, 404);
  if (order.status !== "aangemaakt") {
    return reply({ error: "Deze bestelling is niet meer open voor betaling" }, 400);
  }
  if (order.payment_provider && order.payment_provider !== "mollie") {
    return reply({ error: "Deze bestelling gebruikt een andere betaalmethode" }, 400);
  }

  const { error: updateError } = await db
    .from("anet_orders")
    .update({ payment_provider: "mollie", is_test: true })
    .eq("id", order.id)
    .eq("status", "aangemaakt");
  if (updateError) return reply({ error: updateError.message }, 400);

  return reply({ orderNumber: order.order_number, totalCents: order.total_cents });
}

async function mollieOrderInfo(db: Db, token: unknown) {
  if (!validToken(token)) return reply({ error: "Ongeldige bestelcode" }, 400);
  const { data, error } = await db
    .from("anet_orders")
    .select("payment_provider")
    .eq("access_token", token)
    .maybeSingle();
  if (error) return reply({ error: error.message }, 400);
  if (!data) return reply({ error: "Bestelling niet gevonden" }, 404);
  return reply({ payment_provider: data.payment_provider });
}

async function cancelMollie(db: Db, token: unknown) {
  if (!validToken(token)) return reply({ error: "Ongeldige bestelcode" }, 400);
  // Alleen de houder van de geheime bestelcode kan zijn eigen nog betaalloze Mollie-order
  // annuleren. De bestaande statustrigger zet de voorraad precies één keer terug.
  const { error } = await db
    .from("anet_orders")
    .update({
      status: "geannuleerd",
      admin_note: "Mollie-checkout kon niet worden gestart; voorraad automatisch vrijgegeven.",
    })
    .eq("access_token", token)
    .eq("status", "aangemaakt")
    .eq("payment_provider", "mollie")
    .is("payment_id", null);
  if (error) return reply({ error: error.message }, 400);
  return reply({ ok: true });
}

type VerifiedPayment = {
  paymentId: string;
  status: MolliePaymentStatus;
  orderNumber: number;
  amount: { currency: string; value: string };
};

async function verifiedMolliePayment(paymentId: unknown): Promise<VerifiedPayment | null> {
  if (!isMolliePaymentId(paymentId)) return null;
  const response = await fetch(MOLLIE_VERIFY_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ paymentId }),
  }).catch(() => null);
  if (!response?.ok) return null;
  const value = (await response.json().catch(() => null)) as Partial<VerifiedPayment> | null;
  if (
    !value ||
    value.paymentId !== paymentId ||
    !isMolliePaymentStatus(value.status) ||
    !Number.isSafeInteger(value.orderNumber) ||
    (value.orderNumber ?? 0) <= 0 ||
    value.amount?.currency !== "EUR" ||
    mollieAmountToCents(value.amount.value) === null
  ) {
    return null;
  }
  return value as VerifiedPayment;
}

async function syncMollie(db: Db, paymentId: unknown) {
  if (!MOLLIE_TEST_MODE) return reply({ error: "Live betalingen zijn nog niet geactiveerd" }, 403);
  if (!isMolliePaymentId(paymentId)) return reply({ error: "Ongeldig betaal-id" }, 400);

  // Vertrouw nooit het webhook-bericht: de status en het bedrag komen rechtstreeks van Mollie.
  const payment = await verifiedMolliePayment(paymentId);
  if (!payment) {
    return reply({ error: "De betaalstatus kon niet bij Mollie worden gecontroleerd" }, 502);
  }

  const { data: order, error } = await db
    .from("anet_orders")
    .select("id, status, total_cents, payment_id, paid_at, admin_note")
    .eq("order_number", payment.orderNumber)
    .maybeSingle();
  if (error) return reply({ error: error.message }, 400);
  if (!order) return reply({ ok: true, ignored: "onbekende bestelling" });
  if (order.payment_id && order.payment_id !== payment.paymentId) {
    return reply({ ok: true, ignored: "bestelling heeft al een andere betaling" });
  }
  if (mollieAmountToCents(payment.amount.value) !== order.total_cents) {
    return reply({ error: "Het Mollie-bedrag komt niet overeen met de bestelling" }, 400);
  }

  const current = order.status as AnetOrderStatus;
  const next = orderStatusForMollie(current, payment.status);
  const patch: Record<string, unknown> = {
    payment_provider: "mollie",
    payment_id: payment.paymentId,
    is_test: true,
  };

  if (payment.status === "paid" && !order.paid_at) patch.paid_at = new Date().toISOString();
  if (next) patch.status = next;
  if (next === "geannuleerd") {
    patch.admin_note = `Mollie-betaling ${payment.status}; voorraad automatisch vrijgegeven.`;
  }
  if (payment.status === "paid" && current === "geannuleerd") {
    // Geen automatische heropening: alleen een beheerder kan de voorraad en terugbetaling beoordelen.
    patch.admin_note = [
      order.admin_note,
      "Mollie-betaling ontvangen ná annulering. Controleer handmatig terugbetaling of opnieuw reserveren van voorraad.",
    ]
      .filter(Boolean)
      .join("\n");
  }

  // De statusvoorwaarde maakt gelijktijdige en herhaalde webhooks idempotent. De bestaande
  // databasetrigger boekt voorraad uitsluitend bij een echte statusovergang.
  const { error: updateError } = await db
    .from("anet_orders")
    .update(patch)
    .eq("id", order.id)
    .eq("status", current);
  if (updateError) return reply({ error: updateError.message }, 400);

  return reply({ ok: true, paymentStatus: payment.status, orderStatus: next ?? current });
}
