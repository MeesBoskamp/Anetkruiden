import { createFileRoute } from "@tanstack/react-router";

import { syncMolliePayment } from "@/lib/mollie.server";
import { isMolliePaymentId } from "../../../../supabase/functions/anet-bestellen/mollie";

/** Mollie stuurt alleen een id. De bestelkoppeling haalt de status daarna zelf bij Mollie op. */
export const Route = createFileRoute("/api/public/mollie-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const form = await request.formData().catch(() => null);
        const paymentId = form?.get("id");
        if (!isMolliePaymentId(paymentId)) {
          return Response.json({ error: "Ongeldig Mollie-betaal-id" }, { status: 400 });
        }
        try {
          await syncMolliePayment(paymentId);
          return new Response("ok", {
            status: 200,
            headers: { "Cache-Control": "no-store" },
          });
        } catch (error) {
          console.error("Mollie-webhook verwerken mislukt", error);
          return Response.json({ error: "Verwerking mislukt" }, { status: 502 });
        }
      },
    },
  },
});
