// Pure hulpfuncties voor de Mollie-koppeling. Deze module heeft geen runtime-afhankelijkheden,
// zodat zowel de bestaande bestel-functie als de Vitest-tests dezelfde regels gebruiken.

export const MOLLIE_TEST_MODE = true;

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
    typeof value === "string" &&
    (MOLLIE_PAYMENT_STATUSES as readonly string[]).includes(value)
  );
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
 * Alleen een openstaande bestelling wordt automatisch betaald of geannuleerd.
 * Een latere betaling van een reeds geannuleerde bestelling vraagt handmatige controle:
 * zo wordt er nooit zonder voorraadcontrole opnieuw voorraad gereserveerd.
 */
export function orderStatusForMollie(
  current: AnetOrderStatus,
  payment: MolliePaymentStatus,
): "betaald" | "geannuleerd" | null {
  if (current !== "aangemaakt") return null;
  if (payment === "paid") return "betaald";
  if (payment === "canceled" || payment === "expired" || payment === "failed") {
    return "geannuleerd";
  }
  return null;
}
