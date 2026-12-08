import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { mollieRequest } from "@/lib/mollie.server";
import {
  isMolliePaymentId,
  isMolliePaymentStatus,
  mollieAmountToCents,
} from "../../../../supabase/functions/anet-bestellen/mollie";

const inputSchema = z.object({ paymentId: z.string().max(100) });

/**
 * Interne publieke brug tussen de bestaande bestelkoppeling en Mollie.
 * Geeft bewust geen klantgegevens terug. De aanroeper kan alleen de echte status van een
 * bestaand Mollie-betaal-id opvragen; alle database-wijzigingen gebeuren in anet-bestellen.
 */
export const Route = createFileRoute("/api/public/mollie-status")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let paymentId: string;
        try {
          const parsed = inputSchema.parse(await request.json());
          if (!isMolliePaymentId(parsed.paymentId)) throw new Error("Ongeldig betaal-id");
          paymentId = parsed.paymentId;
        } catch {
          return Response.json({ error: "Ongeldig Mollie-betaal-id" }, { status: 400 });
        }

        try {
          const result = await mollieRequest(`payments/${encodeURIComponent(paymentId)}`);
          const payment = z
            .object({
              id: z.string(),
              status: z.string(),
              amount: z.object({ currency: z.string(), value: z.string() }),
              metadata: z.object({ orderNumber: z.number().int().positive() }),
            })
            .parse(result);
          if (
            payment.id !== paymentId ||
            !isMolliePaymentStatus(payment.status) ||
            payment.amount.currency !== "EUR" ||
            mollieAmountToCents(payment.amount.value) === null
          ) {
            return Response.json({ error: "Onvolledig Mollie-antwoord" }, { status: 502 });
          }
          return Response.json(
            {
              paymentId,
              status: payment.status,
              orderNumber: payment.metadata.orderNumber,
              amount: payment.amount,
            },
            { headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          console.error("Mollie-status ophalen mislukt", error);
          const message = error instanceof Error ? error.message : "Mollie-status niet beschikbaar";
          return Response.json({ error: message }, { status: 502 });
        }
      },
    },
  },
});
