// Teksten van de automatische mails van ANET. Puur TypeScript zonder afhankelijkheden,
// zodat de edge function (Deno) en de tests (vitest) hetzelfde bestand gebruiken.

export type MailKind =
  | "bestelling_ontvangen"
  | "nieuwe_bestelling"
  | "betaald"
  | "verzonden"
  | "herinnering"
  | "geannuleerd";

export type MailOrder = {
  order_number: number;
  is_test: boolean;
  email: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  company_name: string | null;
  street: string;
  house_number: string;
  house_number_addition: string | null;
  postal_code: string;
  city: string;
  customer_note: string | null;
  payer_name: string | null;
  payment_provider: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  track_and_trace: string | null;
  access_token: string;
  id: string;
  created_at: string;
  items: { product_name: string; quantity: number; unit_price_cents: number }[];
};

export type MailContext = {
  siteUrl: string;
  iban: string | null;
  accountName: string | null;
  tikkieUrl: string | null;
  /** Aantal dagen waarbinnen betaald moet zijn, of null als er niet automatisch geannuleerd wordt. */
  cancelDays: number | null;
};

export type Mail = { subject: string; html: string; text: string };

const euro = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
export const formatPrice = (cents: number) => euro.format(cents / 100).replace(/\u00a0/g, " ");

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatIban(iban: string) {
  return iban
    .replace(/\s+/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Link naar track-and-trace: een volledige link blijft staan, een PostNL-code wordt een PostNL-link. */
export function trackingLink(code: string, postalCode: string): string | null {
  const value = code.trim();
  if (/^https:\/\//i.test(value)) return value;
  if (/^3S[A-Z0-9]{8,20}$/i.test(value)) {
    return `https://jouw.postnl.nl/track-and-trace/${encodeURIComponent(value.toUpperCase())}-NL-${encodeURIComponent(postalCode)}`;
  }
  return null;
}

const ORANGE = "#B4510C";

function layout(title: string, bodyHtml: string, footerNote: string): string {
  return `<!DOCTYPE html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#F7F1E8;font-family:Lato,Helvetica,Arial,sans-serif;color:#000000;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F1E8;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;">
<tr><td style="background:#D66211;padding:20px 28px;font-family:'Liberation Serif',Georgia,serif;font-style:italic;font-size:28px;color:#FFFFFF;letter-spacing:1px;">ANET</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.55;">${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px 24px;font-size:12px;line-height:1.5;color:#555555;border-top:1px solid #EEEEEE;">${footerNote}</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:24px 0;"><a href="${escapeHtml(href)}" style="display:inline-block;background:${ORANGE};color:#FFFFFF;text-decoration:none;font-weight:bold;text-transform:uppercase;letter-spacing:1px;font-size:13px;padding:12px 20px;">${escapeHtml(label)}</a></p>`;
}

function p(text: string): string {
  return `<p style="margin:0 0 14px;">${text}</p>`;
}

function itemsTable(order: MailOrder): string {
  const rows = order.items
    .map(
      (i) =>
        `<tr><td style="padding:6px 0;">${i.quantity}× ${escapeHtml(i.product_name)}</td><td align="right" style="padding:6px 0;">${formatPrice(i.unit_price_cents * i.quantity)}</td></tr>`,
    )
    .join("");
  const shipping = order.shipping_cents === 0 ? "gratis" : formatPrice(order.shipping_cents);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:8px 0 18px;border-top:1px solid #000000;">
${rows}
<tr><td style="padding:6px 0;color:#555555;border-top:1px solid #EEEEEE;">Verzendkosten</td><td align="right" style="padding:6px 0;color:#555555;border-top:1px solid #EEEEEE;">${shipping}</td></tr>
<tr><td style="padding:6px 0;font-weight:bold;">Totaal</td><td align="right" style="padding:6px 0;font-weight:bold;">${formatPrice(order.total_cents)}</td></tr>
</table>`;
}

function itemsText(order: MailOrder): string {
  const lines = order.items.map(
    (i) => `${i.quantity}x ${i.product_name}: ${formatPrice(i.unit_price_cents * i.quantity)}`,
  );
  lines.push(
    `Verzendkosten: ${order.shipping_cents === 0 ? "gratis" : formatPrice(order.shipping_cents)}`,
  );
  lines.push(`Totaal: ${formatPrice(order.total_cents)}`);
  return lines.join("\n");
}

function address(order: MailOrder): string[] {
  const lines = [`${order.first_name} ${order.last_name}`];
  if (order.company_name) lines.push(order.company_name);
  lines.push(
    `${order.street} ${order.house_number}${order.house_number_addition ? ` ${order.house_number_addition}` : ""}`,
  );
  lines.push(`${order.postal_code.replace(/^(\d{4})([A-Z]{2})$/, "$1 $2")} ${order.city}`);
  return lines;
}

function orderUrl(order: MailOrder, ctx: MailContext) {
  return `${ctx.siteUrl.replace(/\/$/, "")}/bestelling/${order.access_token}`;
}

const reference = (order: MailOrder) => `ANET-${order.order_number}`;
const testPrefix = (order: MailOrder) => (order.is_test ? "[TEST] " : "");
const CUSTOMER_FOOTER =
  "Je krijgt deze mail omdat je bij ANET (anetkruiden.nl) hebt besteld. Vragen? Beantwoord deze mail gewoon.";

function paymentBlock(order: MailOrder, ctx: MailContext): { html: string; text: string } {
  if (order.payment_provider === "mollie") {
    const url = orderUrl(order, ctx);
    return {
      html:
        p(
          `<strong>Veilig betalen met Mollie:</strong> open je bestelling en kies voor Mollie om je betaling af te ronden of de status te controleren.`,
        ) + button(url, "Betalen via Mollie"),
      text: `Veilig betalen met Mollie: open je bestelling en kies voor Mollie om je betaling af te ronden of de status te controleren.\n${url}`,
    };
  }

  const html: string[] = [];
  const text: string[] = [];
  if (ctx.tikkieUrl) {
    html.push(
      p(
        `<strong>Betalen met Tikkie:</strong> open de Tikkie hieronder en vul precies <strong>${formatPrice(order.total_cents)}</strong> in. Dan weet ik welke bestelling het is.`,
      ),
    );
    html.push(button(ctx.tikkieUrl, `Betaal ${formatPrice(order.total_cents)} met Tikkie`));
    text.push(`Betalen met Tikkie (vul ${formatPrice(order.total_cents)} in): ${ctx.tikkieUrl}`);
  }
  if (ctx.iban && ctx.accountName) {
    html.push(
      p(
        `<strong>${ctx.tikkieUrl ? "Of overmaken" : "Overmaken"}:</strong> ${formatPrice(order.total_cents)} naar ${escapeHtml(formatIban(ctx.iban))} t.n.v. ${escapeHtml(ctx.accountName)}, met kenmerk <strong>${reference(order)}</strong>.`,
      ),
    );
    text.push(
      `${ctx.tikkieUrl ? "Of overmaken" : "Overmaken"}: ${formatPrice(order.total_cents)} naar ${formatIban(ctx.iban)} t.n.v. ${ctx.accountName}, kenmerk ${reference(order)}`,
    );
  }
  if (ctx.cancelDays) {
    html.push(
      p(
        `Graag binnen ${ctx.cancelDays} dagen betalen. Daarna vervalt de bestelling en gaan de producten terug in de winkel.`,
      ),
    );
    text.push(`Graag binnen ${ctx.cancelDays} dagen betalen; daarna vervalt de bestelling.`);
  }
  return { html: html.join(""), text: text.join("\n") };
}

export function buildMail(kind: MailKind, order: MailOrder, ctx: MailContext): Mail {
  const name = escapeHtml(order.first_name);
  const url = orderUrl(order, ctx);
  const ref = reference(order);

  switch (kind) {
    case "bestelling_ontvangen": {
      const pay = paymentBlock(order, ctx);
      return {
        subject: `${testPrefix(order)}Je bestelling ${ref} bij ANET`,
        html: layout(
          "Je bestelling",
          p(`Hoi ${name},`) +
            p(
              `Dank je wel voor je bestelling! Zodra je betaling binnen is, pak ik alles in en stuur ik het op.`,
            ) +
            itemsTable(order) +
            pay.html +
            button(url, "Bekijk je bestelling") +
            p(`Groetjes,<br>Annette`),
          CUSTOMER_FOOTER,
        ),
        text: [
          `Hoi ${order.first_name},`,
          "",
          "Dank je wel voor je bestelling! Zodra je betaling binnen is, pak ik alles in en stuur ik het op.",
          "",
          `Bestelling ${ref}`,
          itemsText(order),
          "",
          pay.text,
          "",
          `Je bestelling bekijken: ${url}`,
          "",
          "Groetjes,",
          "Annette",
        ].join("\n"),
      };
    }

    case "herinnering": {
      const pay = paymentBlock(order, ctx);
      return {
        subject: `${testPrefix(order)}Herinnering: je bestelling ${ref} is nog niet betaald`,
        html: layout(
          "Herinnering",
          p(`Hoi ${name},`) +
            p(
              `Ik zie dat je bestelling ${ref} nog niet betaald is. Misschien is het erbij ingeschoten? Hieronder staat nog een keer hoe je kunt betalen.`,
            ) +
            itemsTable(order) +
            pay.html +
            button(url, "Bekijk je bestelling") +
            p(
              `Heb je al betaald, of wil je de bestelling toch niet? Beantwoord dan deze mail, dan regel ik het.`,
            ) +
            p(`Groetjes,<br>Annette`),
          CUSTOMER_FOOTER,
        ),
        text: [
          `Hoi ${order.first_name},`,
          "",
          `Ik zie dat je bestelling ${ref} nog niet betaald is. Hieronder staat nog een keer hoe je kunt betalen.`,
          "",
          itemsText(order),
          "",
          pay.text,
          "",
          `Je bestelling bekijken: ${url}`,
          "",
          "Heb je al betaald, of wil je de bestelling toch niet? Beantwoord dan deze mail.",
          "",
          "Groetjes,",
          "Annette",
        ].join("\n"),
      };
    }

    case "betaald":
      return {
        subject: `${testPrefix(order)}Betaling ontvangen voor ${ref}`,
        html: layout(
          "Betaling ontvangen",
          p(`Hoi ${name},`) +
            p(
              `Je betaling van ${formatPrice(order.total_cents)} is binnen, dank je wel! Ik ga je bestelling inpakken. Zodra hij onderweg is, krijg je nog een mail.`,
            ) +
            itemsTable(order) +
            p(`Groetjes,<br>Annette`),
          CUSTOMER_FOOTER,
        ),
        text: [
          `Hoi ${order.first_name},`,
          "",
          `Je betaling van ${formatPrice(order.total_cents)} is binnen, dank je wel! Ik ga je bestelling inpakken. Zodra hij onderweg is, krijg je nog een mail.`,
          "",
          itemsText(order),
          "",
          "Groetjes,",
          "Annette",
        ].join("\n"),
      };

    case "verzonden": {
      const code = order.track_and_trace?.trim() || null;
      const link = code ? trackingLink(code, order.postal_code) : null;
      const trackHtml = code
        ? link
          ? button(link, "Volg je pakketje")
          : p(`Je track-and-tracecode: <strong>${escapeHtml(code)}</strong>`)
        : "";
      const trackText = code
        ? link
          ? `Volg je pakketje: ${link}`
          : `Track-and-trace: ${code}`
        : "";
      return {
        subject: `${testPrefix(order)}Je bestelling ${ref} is onderweg`,
        html: layout(
          "Onderweg",
          p(`Hoi ${name},`) +
            p(`Je bestelling is onderweg naar:`) +
            p(address(order).map(escapeHtml).join("<br>")) +
            trackHtml +
            p(`Veel plezier ermee!<br>Groetjes,<br>Annette`),
          CUSTOMER_FOOTER,
        ),
        text: [
          `Hoi ${order.first_name},`,
          "",
          "Je bestelling is onderweg naar:",
          ...address(order),
          "",
          trackText,
          "",
          "Veel plezier ermee!",
          "Groetjes,",
          "Annette",
        ]
          .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
          .join("\n"),
      };
    }

    case "geannuleerd":
      return {
        subject: `${testPrefix(order)}Je bestelling ${ref} is geannuleerd`,
        html: layout(
          "Geannuleerd",
          p(`Hoi ${name},`) +
            p(
              `Je bestelling ${ref} is geannuleerd, omdat er geen betaling is binnengekomen. Je hoeft niets meer te doen.`,
            ) +
            p(
              `Wil je toch nog bestellen? Dat kan altijd op <a href="${escapeHtml(ctx.siteUrl)}" style="color:${ORANGE};">anetkruiden.nl</a>. Heb je wel betaald? Beantwoord dan deze mail, dan zoek ik het uit.`,
            ) +
            p(`Groetjes,<br>Annette`),
          CUSTOMER_FOOTER,
        ),
        text: [
          `Hoi ${order.first_name},`,
          "",
          `Je bestelling ${ref} is geannuleerd, omdat er geen betaling is binnengekomen. Je hoeft niets meer te doen.`,
          "",
          `Wil je toch nog bestellen? Dat kan altijd op ${ctx.siteUrl}. Heb je wel betaald? Beantwoord dan deze mail.`,
          "",
          "Groetjes,",
          "Annette",
        ].join("\n"),
      };

    case "nieuwe_bestelling": {
      const adminUrl = `${ctx.siteUrl.replace(/\/$/, "")}/beheer/bestellingen/${order.id}`;
      const details = [
        ...address(order),
        order.email,
        ...(order.phone ? [order.phone] : []),
        ...(order.payer_name ? [`Naam op bankrekening: ${order.payer_name}`] : []),
        ...(order.customer_note ? [`Opmerking: ${order.customer_note}`] : []),
      ];
      return {
        subject: `${testPrefix(order)}Nieuwe bestelling ${ref}: ${formatPrice(order.total_cents)}`,
        html: layout(
          "Nieuwe bestelling",
          p(
            `Er is een nieuwe bestelling binnen van ${escapeHtml(order.first_name)} ${escapeHtml(order.last_name)}.`,
          ) +
            itemsTable(order) +
            p(details.map(escapeHtml).join("<br>")) +
            button(adminUrl, "Open in het beheer"),
          "Melding uit de webshop van ANET. Het adres voor deze meldingen pas je aan in Beheer > Instellingen.",
        ),
        text: [
          `Nieuwe bestelling ${ref} van ${order.first_name} ${order.last_name}`,
          "",
          itemsText(order),
          "",
          ...details,
          "",
          `Open in het beheer: ${adminUrl}`,
        ].join("\n"),
      };
    }
  }
}
