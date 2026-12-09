import { queryOptions, useQuery } from "@tanstack/react-query";

import { getSupabase, SUPABASE_URL } from "@/lib/supabase";

/** Maximaal aantal per product in één bestelling (zelfde grens als in de database). */
export const MAX_PER_PRODUCT = 5;

/** Winkelinstellingen (tabel anet_settings, één rij). */
export type ShopSettings = {
  ordering_enabled: boolean;
  shipping_cents: number;
  free_shipping_from_cents: number | null;
  /** Dagen tot een herinnering en tot automatisch annuleren van een onbetaalde bestelling (leeg = nooit). */
  unpaid_reminder_days: number | null;
  unpaid_cancel_days: number | null;
  /** Openbare sitekey van Cloudflare Turnstile; leeg = geen controle bij afrekenen. */
  turnstile_site_key: string | null;
};

export const DEFAULT_SETTINGS: ShopSettings = {
  ordering_enabled: false,
  shipping_cents: 0,
  free_shipping_from_cents: null,
  unpaid_reminder_days: null,
  unpaid_cancel_days: null,
  turnstile_site_key: null,
};

export async function fetchShopSettings(): Promise<ShopSettings> {
  const supabase = getSupabase();
  if (!supabase) return DEFAULT_SETTINGS;
  const { data, error } = await supabase
    .from("anet_settings")
    .select(
      "ordering_enabled, shipping_cents, free_shipping_from_cents, unpaid_reminder_days, unpaid_cancel_days, turnstile_site_key",
    )
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return (data as ShopSettings | null) ?? DEFAULT_SETTINGS;
}

export const shopSettingsQuery = queryOptions({
  queryKey: ["shop-settings"],
  queryFn: fetchShopSettings,
  staleTime: 60_000,
});

/** Instellingen in de browser; tijdens het laden (of zonder database) de veilige standaard. */
export function useShopSettings() {
  const { data, isPending } = useQuery(shopSettingsQuery);
  return { settings: data ?? DEFAULT_SETTINGS, loading: isPending };
}

/** Verzendkosten bij een subtotaal: zelfde regel als anet_shipping_for in de database. */
export function shippingFor(
  subtotalCents: number,
  settings: Pick<ShopSettings, "shipping_cents" | "free_shipping_from_cents">,
) {
  if (subtotalCents <= 0) return 0;
  if (
    settings.free_shipping_from_cents != null &&
    subtotalCents >= settings.free_shipping_from_cents
  ) {
    return 0;
  }
  return settings.shipping_cents;
}

/* ──────────────────────────── Bestellen en betalen ──────────────────────────── */

export type CheckoutCustomer = {
  email: string;
  first_name: string;
  last_name: string;
  phone?: string | undefined;
  street: string;
  house_number: string;
  house_number_addition?: string | undefined;
  postal_code: string;
  city: string;
  customer_note?: string | undefined;
  newsletter_opt_in?: boolean;
};

/**
 * Plaatst de bestelling. Prijzen, voorraad en verzendkosten bepaalt de database. Geeft de code voor de bedankpagina.
 * Bezoekers bestellen via de edge function anet-bestellen (met de Turnstile-controle);
 * een ingelogde beheerder roept de database direct aan (proefbestellingen, ook als bestellen uit staat).
 */
export async function placeOrder(
  customer: CheckoutCustomer,
  items: { product_id: string; quantity: number }[],
  website: string,
  turnstileToken?: string | null,
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Bestellen is op dit moment niet mogelijk.");

  const { data: session } = await supabase.auth.getSession();
  let data: unknown;
  if (session.session) {
    const res = await supabase.rpc("anet_place_order", {
      customer,
      items,
      website: website || null,
    });
    if (res.error) throw res.error;
    data = res.data;
  } else {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/anet-bestellen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        customer,
        items,
        website: website || null,
        turnstile_token: turnstileToken || null,
      }),
    });
    data = await res.json().catch(() => null);
    if (!res.ok) {
      const message = (data as { error?: string } | null)?.error;
      throw new Error(message || "De bestelling kon niet worden geplaatst.");
    }
  }
  const token = (data as { token?: string } | null)?.token;
  if (!token) throw new Error("De bestelling kon niet worden geplaatst.");
  return token;
}

export type PaymentInfo = {
  order_number: number;
  reference: string;
  status: string;
  first_name: string;
  last_name: string;
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  created_at: string;
  items: { name: string; quantity: number; unit_price_cents: number }[];
  payment_provider: string | null;
  is_test: boolean;
  /** Uiterste betaaldatum (daarna wordt de bestelling automatisch geannuleerd). */
  pay_before?: string | null;
};

export async function fetchPaymentInfo(token: string): Promise<PaymentInfo | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("anet_order_payment_info", { token });
  if (error) throw error;
  return (data as PaymentInfo | null) ?? null;
}

async function paymentAction(body: Record<string, unknown>) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/anet-bestellen`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as PaymentReply | null;
  if (!res.ok) {
    throw new Error(
      typeof data?.error === "string" ? data.error : "Betalen kan op dit moment niet.",
    );
  }
  return data ?? {};
}

type PaymentReply = {
  error?: unknown;
  checkoutUrl?: unknown;
  paid?: unknown;
  orderStatus?: unknown;
  paymentStatus?: unknown;
};

/**
 * Start (of hervat) de Mollie-betaling van een open bestelling. Het bedrag bepaalt de server
 * uit de bestelling. Geeft de link naar de betaalpagina van Mollie, of `paid` als het al gelukt is.
 */
export async function startPayment(
  token: string,
  lang: "nl" | "en",
): Promise<{ checkoutUrl: string | null; paid: boolean }> {
  const data = await paymentAction({
    action: "betalen",
    token,
    origin: window.location.origin,
    lang,
  });
  return {
    checkoutUrl: typeof data.checkoutUrl === "string" ? data.checkoutUrl : null,
    paid: data.paid === true,
  };
}

/** Laat de server de betaalstatus bij Mollie ophalen (na terugkeer, als de melding van Mollie nog niet binnen is). */
export async function refreshPaymentStatus(
  token: string,
): Promise<{ orderStatus: string | null; paymentStatus: string | null }> {
  const data = await paymentAction({ action: "status", token });
  return {
    orderStatus: typeof data.orderStatus === "string" ? data.orderStatus : null,
    paymentStatus: typeof data.paymentStatus === "string" ? data.paymentStatus : null,
  };
}

/** Leesbare foutmelding voor de klant (de database geeft al Nederlandse meldingen). */
export function checkoutError(err: unknown): string {
  const msg =
    err && typeof err === "object" && "message" in err
      ? String((err as { message: unknown }).message)
      : "";
  if (/anet_orders_email_check/.test(msg)) return "Vul een geldig e-mailadres in.";
  if (/Failed to fetch|NetworkError/i.test(msg))
    return "Geen verbinding. Controleer je internet en probeer het opnieuw.";
  if (msg && !/violates|syntax|function|permission/i.test(msg)) return msg;
  return "Er ging iets mis bij het plaatsen van je bestelling. Probeer het opnieuw of neem contact met me op.";
}
