import { describe, expect, it } from "vitest";

import {
  formatIban,
  isTikkieUrl,
  paymentReference,
  shippingFor,
  tikkieState,
  todayInNl,
} from "@/lib/shop";

describe("Verzendkosten", () => {
  const settings = { shipping_cents: 495, free_shipping_from_cents: 3000 };

  it("rekent verzendkosten onder de grens", () => {
    expect(shippingFor(2990, settings)).toBe(495);
  });

  it("is gratis vanaf de grens", () => {
    expect(shippingFor(3000, settings)).toBe(0);
    expect(shippingFor(4485, settings)).toBe(0);
  });

  it("is nooit gratis zonder grens, en 0 bij een lege mand", () => {
    expect(shippingFor(99999, { shipping_cents: 495, free_shipping_from_cents: null })).toBe(495);
    expect(shippingFor(0, settings)).toBe(0);
  });
});

describe("Tikkie", () => {
  const url = "https://tikkie.me/pay/ANET/abc123";

  it("herkent Tikkie-links", () => {
    expect(isTikkieUrl(url)).toBe(true);
    expect(isTikkieUrl("http://tikkie.me/pay/x")).toBe(false);
    expect(isTikkieUrl("https://tikkie.me.evil.nl/pay")).toBe(false);
  });

  it("geeft de staat van de Tikkie", () => {
    const today = "2026-12-06";
    expect(tikkieState({ tikkie_url: null, tikkie_valid_until: null }, today)).toBe("missing");
    expect(tikkieState({ tikkie_url: url, tikkie_valid_until: "2027-01-31" }, today)).toBe("ok");
    expect(tikkieState({ tikkie_url: url, tikkie_valid_until: "2026-12-13" }, today)).toBe("soon");
    expect(tikkieState({ tikkie_url: url, tikkie_valid_until: "2026-12-06" }, today)).toBe("soon");
    expect(tikkieState({ tikkie_url: url, tikkie_valid_until: "2026-12-05" }, today)).toBe(
      "expired",
    );
  });

  it("rekent de datum in Nederlandse tijd", () => {
    // 23:30 UTC op 31 december is in Nederland al 1 januari.
    expect(todayInNl(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });
});

describe("Overboeken", () => {
  it("maakt kenmerk en leesbaar IBAN", () => {
    expect(paymentReference(1023)).toBe("ANET-1023");
    expect(formatIban("nl91abna0417164300")).toBe("NL91 ABNA 0417 1643 00");
  });
});
