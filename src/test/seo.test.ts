import { describe, expect, it } from "vitest";

import { returnPolicyJsonLd, shippingDetailsJsonLd } from "@/lib/seo";

describe("Google productgegevens", () => {
  it("geeft verzendkosten in euro's binnen Nederland", () => {
    const d = shippingDetailsJsonLd(495);
    expect(d.shippingRate).toEqual({ "@type": "MonetaryAmount", value: "4.95", currency: "EUR" });
    expect(d.shippingDestination.addressCountry).toBe("NL");
    expect(shippingDetailsJsonLd(0).shippingRate.value).toBe("0.00");
  });

  it("noemt 14 dagen retour met link naar de retourpagina", () => {
    expect(returnPolicyJsonLd.merchantReturnDays).toBe(14);
    expect(returnPolicyJsonLd.merchantReturnLink).toBe(
      "https://anetkruiden.nl/verzending-en-retour",
    );
  });
});
