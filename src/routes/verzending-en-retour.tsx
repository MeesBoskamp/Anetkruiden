import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

import { PageShell } from "@/components/site/PageShell";
import { useTr } from "@/lib/i18n";

export const Route = createFileRoute("/verzending-en-retour")({
  head: () =>
    pageHead({
      title: "Verzending en retour | ANET",
      description:
        "Hoe ik je bestelling verstuur binnen Nederland, de levertijd, verzendkosten en hoe retourneren werkt bij ANET.",
      path: "/verzending-en-retour",
    }),
  component: Shipping,
});

function Shipping() {
  const tr = useTr();
  return (
    <PageShell
      title={tr({ nl: "Verzending en retour", en: "Shipping and returns" })}
      intro={tr({
        nl: "Wat je mag verwachten na je bestelling.",
        en: "What to expect after you order.",
      })}
    >
      <h2>Verzending</h2>
      <ul>
        <li>Ik verzend voorlopig alleen binnen Nederland.</li>
        <li>
          Ik pak en verstuur elke bestelling zelf, zo snel mogelijk nadat je betaling binnen is.
        </li>
        <li>
          Vanaf €30 verstuur ik je bestelling gratis. Daaronder zie je de verzendkosten in de
          winkelmand en bij het afrekenen, voordat je bestelt.
        </li>
      </ul>

      <h2>Retourneren</h2>
      <p>
        Je hebt 14 dagen bedenktijd, gerekend vanaf de dag dat je je bestelling ontvangt. Binnen die
        tijd kun je zonder opgave van redenen van je aankoop afzien.
      </p>
      <ul>
        <li>Meld je retour eerst via de contactpagina.</li>
        <li>
          Stuur het product daarna binnen 14 dagen terug. Ook een geopend zakje mag je terugsturen.
          De kosten voor het terugsturen zijn voor jou.
        </li>
        <li>
          Ik betaal het aankoopbedrag, inclusief de standaard verzendkosten, binnen 14 dagen na je
          melding terug. Ik mag daarmee wachten tot ik het product terug heb ontvangen.
        </li>
      </ul>

      <h2>Beschadigd of verkeerd ontvangen?</h2>
      <p>Neem contact met me op met een foto, dan lossen we het samen op.</p>
    </PageShell>
  );
}
