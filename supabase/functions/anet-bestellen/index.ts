// Plaatst bestellingen voor bezoekers en regelt de betaling via Mollie.
// - zonder action: bestelling plaatsen (anet_place_order met de service-rol, na Turnstile)
// - action "betalen": Mollie-betaling voor een open bestelling aanmaken (of de lopende teruggeven)
// - action "status": betaalstatus opnieuw bij Mollie ophalen (bestelpagina na terugkeer)
// - ?mollie=webhook: Mollie meldt een statuswijziging (alleen een betaal-id; de status halen we zelf op)
// Prijzen, voorraad en limieten bewaakt de database. Het bedrag komt altijd uit de bestelling.
// Geheimen (Supabase-secrets): MOLLIE_API_KEY (test_… of live_…), TURNSTILE_SECRET_KEY (optioneel).
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import {
  isMolliePaymentId,
  isMolliePaymentStatus,
  MOLLIE_API,
  mollieAmount,
  mollieAmountToCents,
  mollieKeyMode,
  mollieReturnOrigin,
  orderStatusForMollie,
  paymentStillRunning,
  type AnetOrderStatus,
  type MolliePaymentStatus,
} from "./mollie.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

// Vast, openbaar adres van deze functie; Mollie meldt hier elke statuswijziging.
const WEBHOOK_URL =
  "https://yelbybdesdjsynzdfrit.supabase.co/functions/v1/anet-bestellen?mollie=webhook";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json" },
  });
}

type Payload = {
  action?: unknown;
  token?: unknown;
  origin?: unknown;
  lang?: unknown;
  customer?: unknown;
  items?: unknown;
  website?: unknown;
  turnstile_token?: unknown;
};

type Db = SupabaseClient<any>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false } },
  );

  // Mollie stuurt alleen "id=tr_…" (formulier). We vertrouwen het bericht niet en halen de
  // betaling zelf op. Onbekende id's krijgen ook 200, anders blijft Mollie het opnieuw proberen.
  if (new URL(req.url).searchParams.get("mollie") === "webhook") {
    const form = await req.formData().catch(() => null);
    const paymentId = form?.get("id");
    if (!isMolliePaymentId(paymentId)) return new Response("ok");
    const result = await syncPayment(db, paymentId);
    return result.retry ? new Response("later", { status: 503 }) : new Response("ok");
  }

  let payload: Payload;
  try {
    const raw = await req.text();
    if (raw.length > 10_000) return reply({ error: "De gegevens zijn te lang" }, 413);
    payload = JSON.parse(raw);
  } catch {
    return reply({ error: "Ongeldige aanvraag" }, 400);
  }

  // Betaalacties gebruiken geen Turnstile: ze werken alleen met de geheime bestelcode en
  // wijzigen niets op basis van wat de browser stuurt, alleen op basis van Mollie zelf.
  if (typeof payload.action === "string") {
    switch (payload.action) {
      case "betalen":
        return startPayment(db, payload.token, payload.origin, payload.lang);
      case "status":
        return refreshStatus(db, payload.token);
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
  return (
    typeof token === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)
  );
}

/* ───────────────────────────── Mollie ───────────────────────────── */

type MolliePayment = {
  id: string;
  status: MolliePaymentStatus;
  amount: { currency: string; value: string };
  metadata: { orderNumber?: unknown } | null;
  _links?: { checkout?: { href?: string } };
};

class MollieError extends Error {}

function mollieKey(): string {
  const key = Deno.env.get("MOLLIE_API_KEY")?.trim() ?? "";
  if (!mollieKeyMode(key)) throw new MollieError("MOLLIE_API_KEY ontbreekt of is ongeldig");
  return key;
}

async function mollie(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; idempotencyKey?: string } = {},
): Promise<MolliePayment> {
  const response = await fetch(`${MOLLIE_API}/${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${mollieKey()}`,
      "content-type": "application/json",
      ...(init.idempotencyKey ? { "idempotency-key": init.idempotencyKey } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`Mollie ${path} [${response.status}]`, JSON.stringify(body));
    throw new MollieError(`Mollie gaf een fout (${response.status})`);
  }
  if (
    !body ||
    !isMolliePaymentId(body.id) ||
    !isMolliePaymentStatus(body.status) ||
    body.amount?.currency !== "EUR" ||
    mollieAmountToCents(body.amount?.value) === null
  ) {
    throw new MollieError("Onvolledig antwoord van Mollie");
  }
  return body as MolliePayment;
}

const ORDER_COLUMNS =
  "id, order_number, status, total_cents, payment_provider, payment_id, paid_at, admin_note";

async function orderByToken(db: Db, token: string) {
  return await db.from("anet_orders").select(ORDER_COLUMNS).eq("access_token", token).maybeSingle();
}

/** Maakt een Mollie-betaling voor een open bestelling, of geeft de nog lopende betaling terug. */
async function startPayment(db: Db, token: unknown, origin: unknown, lang: unknown) {
  if (!validToken(token)) return reply({ error: "Ongeldige bestelcode" }, 400);
  const { data: order, error } = await orderByToken(db, token);
  if (error) return reply({ error: "De bestelling kon niet worden geladen" }, 500);
  if (!order) return reply({ error: "Bestelling niet gevonden" }, 404);
  if (order.status !== "aangemaakt") {
    return reply(
      { error: "Deze bestelling staat niet meer open voor betaling", status: order.status },
      409,
    );
  }

  try {
    // Loopt er al een betaling? Dan dezelfde checkout teruggeven in plaats van dubbel betalen.
    if (isMolliePaymentId(order.payment_id)) {
      const existing = await mollie(`payments/${order.payment_id}`);
      if (existing.status === "paid") {
        await applyPayment(db, existing);
        return reply({ paid: true });
      }
      if (paymentStillRunning(existing.status) && existing._links?.checkout?.href) {
        return reply({ checkoutUrl: existing._links.checkout.href });
      }
    }

    const key = mollieKey();
    const payment = await mollie("payments", {
      method: "POST",
      // Zelfde bestelling en zelfde vorige poging = dezelfde betaling (dubbel klikken).
      idempotencyKey: `anet-${order.order_number}-${order.payment_id ?? "eerste"}`,
      body: {
        amount: { currency: "EUR", value: mollieAmount(order.total_cents) },
        description: `ANET bestelling ${order.order_number}`,
        redirectUrl: `${mollieReturnOrigin(origin)}/bestelling/${token}`,
        webhookUrl: WEBHOOK_URL,
        locale: lang === "en" ? "en_US" : "nl_NL",
        metadata: { orderNumber: order.order_number },
      },
    });
    const checkoutUrl = payment._links?.checkout?.href;
    if (!checkoutUrl) throw new MollieError("Mollie gaf geen betaallink terug");

    const { error: updateError } = await db
      .from("anet_orders")
      .update({
        payment_provider: "mollie",
        payment_id: payment.id,
        is_test: mollieKeyMode(key) === "test",
      })
      .eq("id", order.id)
      .eq("status", "aangemaakt");
    if (updateError) console.error("Betaal-id opslaan mislukt", updateError.message);

    return reply({ checkoutUrl });
  } catch (err) {
    console.error("Mollie-betaling starten mislukt", err instanceof Error ? err.message : err);
    return reply({ error: "Betalen kan op dit moment niet. Probeer het zo nog eens." }, 502);
  }
}

/** Bestelpagina na terugkeer van Mollie: status bij Mollie ophalen (voor als de webhook later is). */
async function refreshStatus(db: Db, token: unknown) {
  if (!validToken(token)) return reply({ error: "Ongeldige bestelcode" }, 400);
  const { data: order, error } = await orderByToken(db, token);
  if (error) return reply({ error: "De bestelling kon niet worden geladen" }, 500);
  if (!order) return reply({ error: "Bestelling niet gevonden" }, 404);
  if (order.status !== "aangemaakt" || !isMolliePaymentId(order.payment_id)) {
    return reply({ orderStatus: order.status, paymentStatus: null });
  }
  const result = await syncPayment(db, order.payment_id);
  return reply({
    orderStatus: result.orderStatus ?? order.status,
    paymentStatus: result.paymentStatus ?? null,
  });
}

type SyncResult = { retry?: boolean; orderStatus?: string; paymentStatus?: MolliePaymentStatus };

async function syncPayment(db: Db, paymentId: string): Promise<SyncResult> {
  let payment: MolliePayment;
  try {
    payment = await mollie(`payments/${paymentId}`);
  } catch (err) {
    console.error("Mollie-status ophalen mislukt", err instanceof Error ? err.message : err);
    return { retry: true };
  }
  return await applyPayment(db, payment);
}

/** Verwerkt een bij Mollie opgehaalde betaling. Herhaalde meldingen veranderen niets nogmaals. */
async function applyPayment(db: Db, payment: MolliePayment): Promise<SyncResult> {
  const orderNumber = payment.metadata?.orderNumber;
  if (typeof orderNumber !== "number" || !Number.isSafeInteger(orderNumber)) {
    return { paymentStatus: payment.status };
  }
  const { data: order, error } = await db
    .from("anet_orders")
    .select(ORDER_COLUMNS)
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (error) return { retry: true };
  if (!order) return { paymentStatus: payment.status };

  if (mollieAmountToCents(payment.amount.value) !== order.total_cents) {
    console.error(`Bedrag van ${payment.id} wijkt af van bestelling ${orderNumber}`);
    return { paymentStatus: payment.status, orderStatus: order.status };
  }

  const current = order.status as AnetOrderStatus;
  const next = orderStatusForMollie(current, payment.status);
  const patch: Record<string, unknown> = {};

  if (next === "betaald") {
    patch.status = "betaald";
    patch.payment_provider = "mollie";
    patch.payment_id = payment.id;
    patch.paid_at = new Date().toISOString();
  } else if (payment.status === "paid" && order.payment_id !== payment.id) {
    // Betaald terwijl de bestelling al geannuleerd of al (met een andere betaling) betaald is.
    const note = `Mollie-betaling ${payment.id} ontvangen terwijl de bestelling "${current}" was. Controleer of terugbetalen nodig is.`;
    if (!(order.admin_note ?? "").includes(payment.id)) {
      patch.admin_note = [order.admin_note, note].filter(Boolean).join("\n");
    }
  } else if (payment.status === "paid" && current === "geannuleerd") {
    const note = `Mollie-betaling ${payment.id} kwam binnen ná annulering. Controleer of terugbetalen nodig is.`;
    if (!(order.admin_note ?? "").includes(note)) {
      patch.admin_note = [order.admin_note, note].filter(Boolean).join("\n");
    }
  }

  if (Object.keys(patch).length === 0) {
    return { paymentStatus: payment.status, orderStatus: current };
  }

  // De statusvoorwaarde maakt gelijktijdige en herhaalde meldingen idempotent. De databasetrigger
  // boekt voorraad en zet mails klaar, alleen bij een echte statusovergang.
  const { error: updateError } = await db
    .from("anet_orders")
    .update(patch)
    .eq("id", order.id)
    .eq("status", current);
  if (updateError) {
    console.error("Bestelling bijwerken mislukt", updateError.message);
    return { retry: true };
  }
  return { paymentStatus: payment.status, orderStatus: next ?? current };
}
