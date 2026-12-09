// Pure hulpfuncties voor de Mollie-koppeling. Deze module heeft geen runtime-afhankelijkheden,
// zodat zowel de edge function anet-bestellen als de Vitest-tests dezelfde regels gebruiken.

export const MOLLIE_API = "https://api.mollie.com/v2";
export const SHOP_ORIGIN = "https://anetkruiden.nl";

export const MOLLIE_PAYMENT_STATUSES = [
  "open",
  "canceled",
  "pending",
  "authorized",
  "expired",
  "failed",
  "paid",
] as const;

export type MolliePaymentStatus = (typeof MOLLIE_PAYMENT_STATUSES)[number];
export type AnetOrderStatus =
  | "aangemaakt"
  | "betaald"
  | "in_behandeling"
  | "klaar_voor_verzending"
  | "verzonden"
  | "geannuleerd";

export function isMolliePaymentId(value: unknown): value is string {
  return typeof value === "string" && /^tr_[A-Za-z0-9_-]{1,90}$/.test(value);
}

export function isMolliePaymentStatus(value: unknown): value is MolliePaymentStatus {
  return (
    typeof value === "string" && (MOLLIE_PAYMENT_STATUSES as readonly string[]).includes(value)
  );
}

/** Test of live volgt uit de sleutel zelf: `test_…` of `live_…`. Iets anders is geen geldige sleutel. */
export function mollieKeyMode(key: string | null | undefined): "test" | "live" | null {
  if (!key) return null;
  if (/^test_[A-Za-z0-9]{20,}$/.test(key)) return "test";
  if (/^live_[A-Za-z0-9]{20,}$/.test(key)) return "live";
  return null;
}

/** Mollie vereist een valutabedrag als tekst met precies twee decimalen. */
export function mollieAmount(totalCents: number): string {
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) {
    throw new Error("Ongeldig bestelbedrag");
  }
  return (totalCents / 100).toFixed(2);
}

/** Zet een door Mollie teruggegeven EUR-bedrag weer om naar centen, zonder zwevende komma. */
export function mollieAmountToCents(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+\.\d{2}$/.test(value)) return null;
  const [euros, cents] = value.split(".");
  if (!euros || !cents) return null;
  const result = Number(euros) * 100 + Number(cents);
  return Number.isSafeInteger(result) ? result : null;
}

/**
 * Waar Mollie de klant na het betalen naartoe stuurt. Alleen de eigen winkel, de previews
 * (Lovable en Cloudflare) en localhost tijdens ontwikkelen; al het andere valt terug op de winkel.
 */
export function mollieReturnOrigin(browserOrigin: unknown): string {
  if (typeof browserOrigin !== "string" || !URL.canParse(browserOrigin)) return SHOP_ORIGIN;
  const { protocol, hostname, origin } = new URL(browserOrigin);
  if (protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1")) {
    return origin;
  }
  if (protocol !== "https:") return SHOP_ORIGIN;
  const own =
    hostname === "anetkruiden.nl" ||
    hostname === "www.anetkruiden.nl" ||
    /^([a-z0-9-]+-)?anetkruiden\.[a-z0-9-]+\.workers\.dev$/.test(hostname) ||
    /^(id-preview(-[a-z0-9]+)?|project)--910e06c7-cdd2-463a-9cad-82b49afb1d34(-dev)?(\.[a-z0-9-]+)?\.lovable\.app$/.test(
      hostname,
    );
  return own ? origin : SHOP_ORIGIN;
}

/**
 * Alleen een openstaande bestelling wordt automatisch op betaald gezet.
 * Een mislukte, geannuleerde of verlopen betaling annuleert de bestelling níet: de klant kan
 * vanaf de bestelpagina opnieuw betalen. Blijft de bestelling onbetaald, dan annuleert de
 * database hem na het ingestelde aantal dagen en komt de voorraad terug.
 * Een betaling van een bestelling die al geannuleerd of betaald is, vraagt handmatige controle.
 */
export function orderStatusForMollie(
  current: AnetOrderStatus,
  payment: MolliePaymentStatus,
): "betaald" | null {
  return current === "aangemaakt" && payment === "paid" ? "betaald" : null;
}

/** Bij deze statussen loopt de betaling nog (of is hij gelukt): geen nieuwe betaling aanmaken. */
export function paymentStillRunning(status: MolliePaymentStatus): boolean {
  return status === "open" || status === "pending" || status === "authorized" || status === "paid";
}
