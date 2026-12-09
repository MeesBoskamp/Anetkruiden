import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

import { PageShell } from "@/components/site/PageShell";
import { site } from "@/content/site";
import { useTr } from "@/lib/i18n";
import { Brand } from "@/components/site/Brand";

export const Route = createFileRoute("/algemene-voorwaarden")({
  head: () =>
    pageHead({
      title: "Algemene voorwaarden | ANET",
      description: "De algemene voorwaarden van de webshop van ANET.",
      path: "/algemene-voorwaarden",
    }),
  component: Terms,
});

function Terms() {
  const tr = useTr();
  return (
    <PageShell title={tr({ nl: "Algemene voorwaarden", en: "Terms and conditions" })} draft>
      <p>
        Deze voorwaarden zijn van toepassing op alle aanbiedingen en bestellingen van <Brand />
        {site.kvk ? `, KvK ${site.kvk}` : ""}
        {site.address ? `, gevestigd te ${site.address}` : ""}.
      </p>
      <h2>1. Aanbod en prijzen</h2>
      <p>
        Alle prijzen zijn in euro&apos;s en inclusief btw. De verzendkosten zie je voordat je
        bestelt. Vanaf €30 is verzending binnen Nederland gratis.
      </p>
      <h2>2. Bestelling en betaling</h2>
      <p>
        Je betaalt direct bij het bestellen, via de beveiligde betaalpagina van Mollie (bijvoorbeeld
        met iDEAL). Je bestelling is definitief zodra je betaling binnen is; daarna krijg je een
        bevestiging per mail. Rond je de betaling niet af, dan vervalt de bestelling na twee dagen.
        Ik verstuur je bestelling zodra je betaling binnen is.
      </p>
      <h2>3. Levering</h2>
      <p>
        Ik lever alleen binnen Nederland. Ik verstuur je bestelling zo snel mogelijk na ontvangst
        van je betaling, en uiterlijk binnen 30 dagen. Zie ook de pagina Verzending en retour.
      </p>
      <h2>4. Herroepingsrecht</h2>
      <p>
        Je hebt 14 dagen bedenktijd, gerekend vanaf de dag dat je je bestelling ontvangt. Meld het
        via de contactpagina als je van je aankoop afziet en stuur het product daarna binnen 14
        dagen terug. De kosten voor het terugsturen zijn voor jou. Ik betaal het aankoopbedrag,
        inclusief de standaard verzendkosten, binnen 14 dagen na je melding terug. Ik mag daarmee
        wachten tot ik het product terug heb ontvangen.
      </p>
      <h2>5. Klachten</h2>
      <p>
        Is er iets niet in orde met je bestelling? Laat het me via de contactpagina weten, het
        liefst met een foto. Ik reageer binnen 14 dagen en zoek samen met je naar een oplossing.
      </p>
      <h2>6. Toepasselijk recht</h2>
      <p>Op alle overeenkomsten is Nederlands recht van toepassing.</p>
    </PageShell>
  );
}
