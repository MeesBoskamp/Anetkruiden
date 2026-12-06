import type { Text } from "@/lib/i18n";

/**
 * Centrale plek voor bedrijfsgegevens en vaste teksten.
 * Lege velden worden op de site niet getoond. Vul ze in zodra ze bekend zijn:
 * e-mail, adres, KvK en btw zijn wettelijk verplicht voor een webshop.
 */
export const site = {
  name: "ANET",
  domain: "anetkruiden.nl",
  email: "", // wordt info@anetkruiden.nl zodra dat adres bestaat
  phone: "",
  address: "",
  kvk: "",
  vat: "",
};

/** Berichten in de aankondigingsbalk. */
export const announcements: Text[] = [
  {
    nl: "Kruiden uit eigen tuin in het Naardermeer",
    en: "Herbs from my own garden in the Naardermeer",
  },
  {
    nl: "Gratis verzending binnen Nederland vanaf €30",
    en: "Free shipping within the Netherlands from €30",
  },
];
