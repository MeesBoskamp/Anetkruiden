// Verstuurt de mails uit de wachtrij anet_email_outbox via Brevo.
// Wordt aangeroepen door de database (pg_net) zodra er een mail klaarstaat, en elke 5 minuten
// door pg_cron. Neemt geen invoer aan: hij verwerkt alleen wat al in de wachtrij staat.
// Geheimen (Supabase-secrets, nooit in de code): BREVO_API_KEY.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

import { buildMail, type MailKind, type MailOrder } from "./anet-mail-templates.ts";

const CUSTOMER_KINDS: MailKind[] = [
  "bestelling_ontvangen",
  "betaald",
  "verzonden",
  "herinnering",
  "geannuleerd",
];

type OutboxRow = { id: string; order_id: string | null; kind: MailKind; attempts: number };

Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }
  const apiKey = Deno.env.get("BREVO_API_KEY");
  if (!apiKey) {
    // Zonder sleutel blijven mails wachten (en vervallen ze na 2 dagen).
    return Response.json({ ok: false, reason: "BREVO_API_KEY ontbreekt" });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    {
      auth: { persistSession: false },
    },
  );

  const { data: claimed, error: claimError } = await db.rpc("anet_claim_emails", { max_count: 20 });
  if (claimError) {
    console.error("claim", claimError);
    return Response.json({ ok: false }, { status: 500 });
  }
  const rows = (claimed ?? []) as OutboxRow[];
  if (rows.length === 0) return Response.json({ ok: true, sent: 0 });

  const [{ data: shop }, { data: mail }, { data: tikkie }] = await Promise.all([
    db.from("anet_settings").select("iban, account_name, unpaid_cancel_days").eq("id", 1).single(),
    db.from("anet_mail_settings").select("*").eq("id", 1).single(),
    db.rpc("anet_current_tikkie"),
  ]);
  if (!mail) {
    console.error("anet_mail_settings ontbreekt");
    return Response.json({ ok: false }, { status: 500 });
  }

  let sent = 0;
  for (const row of rows) {
    try {
      const { data: order, error } = await db
        .from("anet_orders")
        .select("*, items:anet_order_items(product_name, quantity, unit_price_cents)")
        .eq("id", row.order_id)
        .maybeSingle();
      if (error) throw error;
      if (!order) {
        await finish(db, row.id, "overgeslagen", "Bestelling bestaat niet meer");
        continue;
      }

      const to = CUSTOMER_KINDS.includes(row.kind) ? (order.email as string) : mail.notify_email;
      if (!to) {
        await finish(db, row.id, "overgeslagen", "Geen adres voor meldingen ingesteld");
        continue;
      }
      // Een herinnering of betaalmail heeft geen zin meer als de status intussen anders is.
      if (row.kind === "herinnering" && order.status !== "aangemaakt") {
        await finish(db, row.id, "overgeslagen", "Bestelling is niet meer open");
        continue;
      }

      const content = buildMail(row.kind, order as MailOrder, {
        siteUrl: mail.site_url,
        iban: shop?.iban ?? null,
        accountName: shop?.account_name ?? null,
        tikkieUrl: order.status === "aangemaakt" ? ((tikkie as string | null) ?? null) : null,
        cancelDays: shop?.unpaid_cancel_days ?? null,
      });

      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": apiKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: { email: mail.from_email, name: mail.from_name },
          to: [
            {
              email: to,
              name: CUSTOMER_KINDS.includes(row.kind)
                ? `${order.first_name} ${order.last_name}`
                : undefined,
            },
          ],
          replyTo: { email: mail.reply_to ?? mail.from_email },
          subject: content.subject,
          htmlContent: content.html,
          textContent: content.text,
          tags: ["anet", row.kind],
        }),
      });
      if (!res.ok) {
        throw new Error(`Brevo ${res.status}: ${(await res.text()).slice(0, 300)}`);
      }
      await finish(db, row.id, "verstuurd", null);
      sent++;
    } catch (err) {
      console.error("mail", row.id, err);
      await finish(
        db,
        row.id,
        "mislukt",
        String(err instanceof Error ? err.message : err).slice(0, 500),
      );
    }
  }
  return Response.json({ ok: true, sent });
});

async function finish(
  db: SupabaseClient<any>,
  id: string,
  status: "verstuurd" | "mislukt" | "overgeslagen",
  error: string | null,
) {
  await db
    .from("anet_email_outbox")
    .update({
      status,
      last_error: error,
      sent_at: status === "verstuurd" ? new Date().toISOString() : null,
      locked_at: null,
    })
    .eq("id", id);
}
