import { queryOptions, useQuery } from "@tanstack/react-query";

import { getSupabase } from "@/lib/supabase";

/** Maximaal aantal per product in één bestelling (zelfde grens als in de database). */
export const MAX_PER_PRODUCT = 5;

/** Winkelinstellingen (tabel anet_settings, één rij). */
export type ShopSettings = {
  ordering_enabled: boolean;
  shipping_cents: number;
  free_shipping_from_cents: number | null;
  iban: string | null;
  account_name: string | null;
  /** Eén Tikkie met open bedrag voor alle bestellingen. */
  tikkie_url: string | null;
  tikkie_valid_until: string | null;
};

export const DEFAULT_SETTINGS: ShopSettings = {
  ordering_enabled: false,
  shipping_cents: 0,
  free_shipping_from_cents: null,
  iban: null,
  account_name: null,
  tikkie_url: null,
  tikkie_valid_until: null,
};

export async function fetchShopSettings(): Promise<ShopSettings> {
  const supabase = getSupabase();
  if (!supabase) return DEFAULT_SETTINGS;
  const { data, error } = await supabase
    .from("anet_settings")
    .select(
      "ordering_enabled, shipping_cents, free_shipping_from_cents, iban, account_name, tikkie_url, tikkie_valid_until",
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

/** Betalingskenmerk dat de klant bij een overboeking invult. */
export function paymentReference(orderNumber: number) {
  return `ANET-${orderNumber}`;
}

/** "NL91ABNA0417164300" → "NL91 ABNA 0417 1643 00" */
export function formatIban(iban: string) {
  return iban
    .replace(/\s+/g, "")
    .toUpperCase()
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Datum als "2026-12-31" in Nederlandse tijd. */
export function todayInNl(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(now);
}

export type TikkieState = "missing" | "ok" | "soon" | "expired";

/** Staat van de Tikkie: ontbreekt, geldig, verloopt binnen `soonDays` dagen, of verlopen. */
export function tikkieState(
  settings: Pick<ShopSettings, "tikkie_url" | "tikkie_valid_until">,
  today = todayInNl(),
  soonDays = 7,
): TikkieState {
  if (!settings.tikkie_url) return "missing";
  const until = settings.tikkie_valid_until;
  if (!until) return "ok";
  if (until < today) return "expired";
  const days = (Date.parse(until) - Date.parse(today)) / 86_400_000;
  return days <= soonDays ? "soon" : "ok";
}

export function isTikkieUrl(url: string) {
  return /^https:\/\/([a-z0-9-]+\.)*tikkie\.me\//i.test(url.trim());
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
  /** Naam op de bankrekening, alleen als die anders is dan de naam van de klant. */
  payer_name?: string | undefined;
};

/** Plaatst de bestelling. Prijzen, voorraad en verzendkosten bepaalt de database. Geeft de code voor de bedankpagina. */
export async function placeOrder(
  customer: CheckoutCustomer,
  items: { product_id: string; quantity: number }[],
  website: string,
): Promise<string> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Bestellen is op dit moment niet mogelijk.");
  const { data, error } = await supabase.rpc("anet_place_order", {
    customer,
    items,
    website: website || null,
  });
  if (error) throw error;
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
  payer_name: string | null;
  tikkie_url: string | null;
  iban: string | null;
  account_name: string | null;
};

export async function fetchPaymentInfo(token: string): Promise<PaymentInfo | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("anet_order_payment_info", { token });
  if (error) throw error;
  return (data as PaymentInfo | null) ?? null;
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
