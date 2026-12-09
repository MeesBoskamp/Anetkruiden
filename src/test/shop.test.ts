import { describe, expect, it } from "vitest";

import { shippingFor } from "@/lib/shop";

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
