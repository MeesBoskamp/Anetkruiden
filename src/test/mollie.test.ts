import { describe, expect, it } from "vitest";

import {
  isMolliePaymentId,
  mollieAmount,
  mollieAmountToCents,
  mollieKeyMode,
  mollieReturnOrigin,
  orderStatusForMollie,
  paymentStillRunning,
} from "../../supabase/functions/anet-bestellen/mollie";

describe("Mollie-koppeling", () => {
  it("leidt test of live af uit de sleutel", () => {
    expect(mollieKeyMode("test_abcdefghijklmnopqrstuvwxyz1234")).toBe("test");
    expect(mollieKeyMode("live_abcdefghijklmnopqrstuvwxyz1234")).toBe("live");
    expect(mollieKeyMode("")).toBeNull();
    expect(mollieKeyMode("access_abcdefghijklmnopqrstuvwxyz")).toBeNull();
    expect(mollieKeyMode(undefined)).toBeNull();
  });

  it("accepteert alleen echte winkel- en previewhosts voor de terugkeer", () => {
    expect(mollieReturnOrigin("https://anetkruiden.nl")).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin("https://www.anetkruiden.nl")).toBe("https://www.anetkruiden.nl");
    expect(mollieReturnOrigin("https://anetkruiden.nl.evil.example")).toBe(
      "https://anetkruiden.nl",
    );
    expect(mollieReturnOrigin("javascript:alert(1)")).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin("http://localhost:8080")).toBe("http://localhost:8080");
    expect(mollieReturnOrigin("http://anetkruiden.nl")).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin(undefined)).toBe("https://anetkruiden.nl");
    expect(mollieReturnOrigin("https://claude-test-anetkruiden.voorbeeld.workers.dev")).toBe(
      "https://claude-test-anetkruiden.voorbeeld.workers.dev",
    );
    expect(mollieReturnOrigin("https://evil.workers.dev")).toBe("https://anetkruiden.nl");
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
    "laat een open bestelling bij %s openstaan, zodat de klant opnieuw kan betalen",
    (status) => {
      expect(orderStatusForMollie("aangemaakt", status)).toBeNull();
      expect(paymentStillRunning(status)).toBe(false);
    },
  );

  it.each(["open", "pending", "authorized"] as const)(
    "laat een open bestelling bij %s ongewijzigd",
    (status) => {
      expect(orderStatusForMollie("aangemaakt", status)).toBeNull();
      expect(paymentStillRunning(status)).toBe(true);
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
