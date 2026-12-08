import { describe, expect, it } from "vitest";

import { mollieReturnOrigin, MOLLIE_TEST_MODE } from "@/lib/mollie";
import {
  MOLLIE_TEST_MODE as ORDER_TEST_MODE,
  isMolliePaymentId,
  mollieAmount,
  mollieAmountToCents,
  orderStatusForMollie,
} from "../../supabase/functions/anet-bestellen/mollie";

describe("Mollie testomgeving", () => {
  it("activeert geen live betalingen", () => {
    expect(MOLLIE_TEST_MODE).toBe(true);
    expect(ORDER_TEST_MODE).toBe(true);
  });

  it("accepteert alleen echte winkel- en previewhosts voor de terugkeer", () => {
    expect(mollieReturnOrigin("https://anetkruiden.nl")).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin("https://www.anetkruiden.nl")).toBe("https://www.anetkruiden.nl");
    expect(mollieReturnOrigin("https://anetkruiden.nl.evil.example")).toBe(
      "https://anetkruiden.nl",
    );
    expect(mollieReturnOrigin("javascript:alert(1)")).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin("http://localhost:8080")).toBe("http://localhost:8080");
  });

  it("valideert betaal-id's", () => {
    expect(isMolliePaymentId("tr_test123")).toBe(true);
    expect(isMolliePaymentId("tr_abc/../orders")).toBe(false);
    expect(isMolliePaymentId("payment_123")).toBe(false);
  });
});

describe("Mollie-bedragen", () => {
  it("gebruikt exact twee decimalen", () => {
    expect(mollieAmount(1235)).toBe("12.35");
    expect(mollieAmount(500)).toBe("5.00");
    expect(mollieAmountToCents("12.35")).toBe(1235);
    expect(mollieAmountToCents("5.00")).toBe(500);
  });

  it("weigert ongeldige of afwijkende bedragsnotaties", () => {
    expect(() => mollieAmount(0)).toThrow("Ongeldig bestelbedrag");
    expect(() => mollieAmount(12.5)).toThrow("Ongeldig bestelbedrag");
    expect(mollieAmountToCents("12.5")).toBeNull();
    expect(mollieAmountToCents("12,35")).toBeNull();
  });
});

describe("Mollie-status naar bestelstatus", () => {
  it("markeert een open bestelling bij paid als betaald", () => {
    expect(orderStatusForMollie("aangemaakt", "paid")).toBe("betaald");
  });

  it.each(["canceled", "expired", "failed"] as const)(
    "annuleert een open bestelling bij %s",
    (status) => {
      expect(orderStatusForMollie("aangemaakt", status)).toBe("geannuleerd");
    },
  );

  it.each(["open", "pending", "authorized"] as const)(
    "laat een open bestelling bij %s ongewijzigd",
    (status) => {
      expect(orderStatusForMollie("aangemaakt", status)).toBeNull();
    },
  );

  it("verwerkt een herhaalde paid-webhook niet opnieuw", () => {
    expect(orderStatusForMollie("betaald", "paid")).toBeNull();
    expect(orderStatusForMollie("verzonden", "paid")).toBeNull();
  });

  it("heropent een geannuleerde bestelling niet automatisch bij een late betaling", () => {
    expect(orderStatusForMollie("geannuleerd", "paid")).toBeNull();
  });

  it("annuleert een al betaalde bestelling niet bij een oude failure-webhook", () => {
    expect(orderStatusForMollie("betaald", "failed")).toBeNull();
  });
});
