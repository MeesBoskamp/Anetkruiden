import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { mollieReturnOrigin, mollieWebhookUrl } from "@/lib/mollie";
import {
  cancelUnpaidMollieOrder,
  mollieRequest,
  startMollieOrder,
  syncMolliePayment,
} from "@/lib/mollie.server";
import { mollieAmount } from "../../supabase/functions/anet-bestellen/mollie";

const inputSchema = z.object({
  token: z.string().uuid(),
  origin: z.string().url().max(300),
});

const paymentSchema = z.object({
  id: z.string().regex(/^tr_[A-Za-z0-9_-]{1,90}$/),
  _links: z.object({ checkout: z.object({ href: z.string().url() }) }),
});

export const createMollieCheckout = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => inputSchema.parse(input))
  .handler(async ({ data }) => {
    // De bestaande bestelkoppeling leest bedrag en ordernummer opnieuw uit de database.
    const order = await startMollieOrder(data.token);

    let payment: z.infer<typeof paymentSchema>;
    try {
      const result = await mollieRequest("payments", {
        method: "POST",
        idempotencyKey: `payment-${order.orderNumber}`,
        body: {
          amount: { currency: "EUR", value: (order.totalCents / 100).toFixed(2) },
          description: `ANET-${order.orderNumber}`,
          redirectUrl: `${mollieReturnOrigin(data.origin)}/bestelling/${data.token}`,
          webhookUrl: mollieWebhookUrl(),
          metadata: { orderNumber: order.orderNumber },
        },
      });
      payment = paymentSchema.parse(result);
    } catch (error) {
      // Er is geen bruikbare Mollie-checkout: maak de reservering van de voorraad ongedaan.
      await cancelUnpaidMollieOrder(data.token).catch((cancelError) =>
        console.error("Bestelling na Mollie-fout annuleren mislukt", cancelError),
      );
      throw error;
    }

    // Koppel het betaal-id direct; zo niet, dan doet de webhook dit alsnog.
    await syncMolliePayment(payment.id).catch((error) =>
      console.error("Mollie-betaling direct koppelen mislukt; webhook volgt", error),
    );

    return { checkoutUrl: payment._links.checkout.href };
  });
