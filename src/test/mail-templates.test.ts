import { describe, expect, it } from "vitest";

import {
  buildMail,
  escapeHtml,
  trackingLink,
  type MailContext,
  type MailOrder,
} from "../../supabase/functions/anet-mail/anet-mail-templates";

const order: MailOrder = {
  id: "00000000-0000-0000-0000-000000000001",
  order_number: 1001,
  is_test: false,
  email: "klant@example.com",
  first_name: "Sanne",
  last_name: "de <Vries>",
  phone: null,
  company_name: null,
  street: "Dorpsstraat",
  house_number: "12",
  house_number_addition: "a",
  postal_code: "1234AB",
  city: "Naarden",
  customer_note: null,
  payer_name: null,
  payment_provider: null,
  subtotal_cents: 2450,
  shipping_cents: 0,
  total_cents: 2450,
  track_and_trace: null,
  access_token: "11111111-2222-3333-4444-555555555555",
  created_at: "2026-12-06T12:00:00Z",
  items: [{ product_name: "Kamille", quantity: 2, unit_price_cents: 1225 }],
};

const ctx: MailContext = {
  siteUrl: "https://anetkruiden.nl",
  iban: "NL91ABNA0417164300",
  accountName: "A. van Driel",
  tikkieUrl: "https://tikkie.me/pay/abc",
  cancelDays: 7,
};

describe("automatische mails", () => {
  it("bevestiging bevat bedrag, Tikkie, IBAN met kenmerk en de link naar de bestelling", () => {
    const mail = buildMail("bestelling_ontvangen", order, ctx);
    expect(mail.subject).toBe("Je bestelling ANET-1001 bij ANET");
    expect(mail.text).toContain("€ 24,50");
    expect(mail.text).toContain("https://tikkie.me/pay/abc");
    expect(mail.text).toContain("NL91 ABNA 0417 1643 00");
    expect(mail.text).toContain("kenmerk ANET-1001");
    expect(mail.text).toContain("binnen 7 dagen");
    expect(mail.html).toContain(
      "https://anetkruiden.nl/bestelling/11111111-2222-3333-4444-555555555555",
    );
    expect(mail.text).toContain("Verzendkosten: gratis");
  });

  it("zet klantgegevens veilig in de HTML", () => {
    const mail = buildMail("nieuwe_bestelling", order, ctx);
    expect(mail.html).toContain("de &lt;Vries&gt;");
    expect(mail.html).not.toContain("de <Vries>");
    expect(mail.html).toContain("/beheer/bestellingen/00000000-0000-0000-0000-000000000001");
  });

  it("zonder Tikkie alleen overmaken", () => {
    const mail = buildMail("herinnering", order, { ...ctx, tikkieUrl: null });
    expect(mail.text).not.toContain("Tikkie");
    expect(mail.text).toContain("Overmaken:");
  });

  it("Mollie-bestellingen krijgen geen Tikkie- of overboekingsinstructies", () => {
    const mail = buildMail("bestelling_ontvangen", { ...order, payment_provider: "mollie" }, ctx);
    expect(mail.text).toContain("Veilig betalen met Mollie");
    expect(mail.text).not.toContain("Tikkie");
    expect(mail.text).not.toContain("Overmaken:");
    expect(mail.html).toContain("Betalen via Mollie");
  });

  it("testbestellingen zijn herkenbaar", () => {
    expect(buildMail("betaald", { ...order, is_test: true }, ctx).subject).toMatch(/^\[TEST\] /);
  });

  it("verzendmail met PostNL-code wordt een volglink", () => {
    const mail = buildMail("verzonden", { ...order, track_and_trace: "3SABCD1234567" }, ctx);
    expect(mail.text).toContain("https://jouw.postnl.nl/track-and-trace/3SABCD1234567-NL-1234AB");
    expect(mail.text).toContain("Dorpsstraat 12 a");
    expect(mail.text).toContain("1234 AB Naarden");
  });

  it("verzendmail met een onbekende code toont de code zelf", () => {
    const mail = buildMail("verzonden", { ...order, track_and_trace: "ABC-123" }, ctx);
    expect(mail.text).toContain("Track-and-trace: ABC-123");
  });

  it("hulpfuncties", () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
    expect(trackingLink("https://example.com/t/1", "1234AB")).toBe("https://example.com/t/1");
    expect(trackingLink("123", "1234AB")).toBeNull();
  });
});
