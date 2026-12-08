import { z } from "zod";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/mollie";
const ORDER_FUNCTION_URL =
  "https://yelbybdesdjsynzdfrit.supabase.co/functions/v1/anet-bestellen";

/** Alleen server-side: de Mollie-koppeling en haar sleutels komen nooit in de browserbundle. */
export async function mollieRequest(
  path: string,
  init: { method?: "GET" | "POST" | "DELETE"; body?: unknown; idempotencyKey?: string } = {},
): Promise<unknown> {
  const method = init.method ?? "GET";
  if (method !== "GET" && !init.idempotencyKey) {
    throw new Error(`Mollie ${method} ${path} heeft een idempotencyKey nodig`);
  }
  // Cloudflare gebruikt de expliciet gevraagde MOLLIE_API_KEY; de Lovable-preview kan de
  // veilig gekoppelde Mollie-testverbinding gebruiken. Beide sleutels blijven server-only.
  const directKey = process.env["MOLLIE_API_KEY"];
  const lovableKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["MOLLIE_CONNECTION_KEY"];
  if (!directKey && (!lovableKey || !connectionKey)) {
    throw new Error("Mollie is nog niet gekoppeld. Koppel eerst de testomgeving.");
  }
  const response = await fetch(
    directKey ? `https://api.mollie.com/v2/${path}` : `${GATEWAY_URL}/${path}`,
    {
    method,
    headers: {
      Authorization: `Bearer ${directKey || lovableKey}`,
      ...(!directKey && connectionKey ? { "X-Connection-Api-Key": connectionKey } : {}),
      "Content-Type": "application/json",
      ...(init.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  });
  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Mollie ${path} mislukt [${response.status}]: ${errorBody}`);
    throw new Error(`Mollie-verzoek mislukt [${response.status}]: ${errorBody}`);
  }
  return response.status === 204 ? null : response.json();
}

const startResultSchema = z.object({
  orderNumber: z.number().int().positive(),
  totalCents: z.number().int().positive(),
});

async function orderFunction(payload: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(ORDER_FUNCTION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) {
    throw new Error(body?.error || "De bestelling kon niet worden bijgewerkt.");
  }
  return body;
}

/** Markeert de open bestelling als Mollie-test en leest het bedrag opnieuw uit de administratie. */
export async function startMollieOrder(token: string) {
  const result = await orderFunction({ action: "mollie-start", token });
  return startResultSchema.parse(result);
}

/** Laat de bestaande bestelkoppeling de bij Mollie opgehaalde status verwerken. */
export async function syncMolliePayment(paymentId: string) {
  return orderFunction({ action: "mollie-sync", paymentId });
}

/** Alleen mogelijk vóórdat Mollie een betaling heeft aangemaakt; de voorraad komt dan terug. */
export async function cancelUnpaidMollieOrder(token: string) {
  return orderFunction({ action: "mollie-cancel", token });
}
