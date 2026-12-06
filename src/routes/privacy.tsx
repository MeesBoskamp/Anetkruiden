import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

import { PageShell } from "@/components/site/PageShell";
import { site } from "@/content/site";
import { useTr } from "@/lib/i18n";
import { Brand } from "@/components/site/Brand";

export const Route = createFileRoute("/privacy")({
  head: () =>
    pageHead({
      title: "Privacyverklaring | ANET",
      description: "Hoe ANET omgaat met je persoonsgegevens bij bestellingen en contact.",
      path: "/privacy",
    }),
  component: Privacy,
});

function Privacy() {
  const tr = useTr();
  return (
    <PageShell title={tr({ nl: "Privacyverklaring", en: "Privacy policy" })} draft>
      <p>
        <Brand />
        {site.kvk ? ` (KvK ${site.kvk})` : ""} is verantwoordelijk voor de verwerking van
        persoonsgegevens zoals beschreven in deze verklaring.
        {site.email ? ` Contact: ${site.email}.` : ""}
      </p>
      <h2>Welke gegevens ik verwerk</h2>
      <ul>
        <li>
          Gegevens die je invult bij een bestelling: naam, adres, e-mailadres en eventueel je
          telefoonnummer.
        </li>
        <li>Als je dat invult: de naam op je bankrekening, zodat ik je betaling kan herkennen.</li>
        <li>Je taalvoorkeur en winkelmand, bewaard in je eigen browser.</li>
      </ul>
      <h2>Waarvoor ik ze gebruik</h2>
      <p>
        Om je bestelling uit te voeren en te verzenden, om je betaling te controleren en voor mijn
        administratie.
      </p>
      <h2>Met wie ik gegevens deel</h2>
      <p>
        Ik verkoop je gegevens nooit. Ik gebruik een paar diensten om de webshop te laten werken:
        Cloudflare (hosting van de website) en Supabase (de database waarin bestellingen staan).
        Betaal je met een Tikkie of een overboeking, dan verwerkt jouw en mijn bank de betaling.
        Voor het versturen geef ik je naam en adres door aan de vervoerder.
      </p>
      <h2>Bewaartermijn</h2>
      <p>
        Gegevens van bestellingen bewaar ik 7 jaar, omdat de belastingwet dat verplicht. Daarna
        verwijder ik ze.
      </p>
      <h2>Je rechten</h2>
      <p>
        Je kunt je gegevens inzien, laten corrigeren of laten verwijderen. Stuur me daarvoor een
        bericht via de contactpagina. Je kunt ook een klacht indienen bij de Autoriteit
        Persoonsgegevens.
      </p>
    </PageShell>
  );
}
