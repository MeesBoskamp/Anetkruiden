import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

import { PageShell } from "@/components/site/PageShell";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useTr, type Text } from "@/lib/i18n";

export const Route = createFileRoute("/faq")({
  head: () =>
    pageHead({
      title: "Veelgestelde vragen | ANET",
      description:
        "Antwoorden op veelgestelde vragen over bestellen, betalen, verzenden en het bewaren van kruiden van ANET.",
      path: "/faq",
    }),
  component: Faq,
});

const items: { q: Text; a: Text }[] = [
  {
    q: { nl: "Hoe bestel ik?", en: "How do I order?" },
    a: {
      nl: "Kies je producten, doe ze in de winkelmand en reken af. Na je bestelling zie je hoe je betaalt: met een Tikkie of via een bankoverschrijving.",
      en: "Choose your products, add them to the cart and check out. After ordering you will see how to pay: with a Tikkie or by bank transfer.",
    },
  },
  {
    q: { nl: "Waar verzend je naartoe?", en: "Where do you ship?" },
    a: { nl: "Voorlopig alleen binnen Nederland.", en: "For now only within the Netherlands." },
  },
  {
    q: { nl: "Hoe snel wordt mijn bestelling verzonden?", en: "How quickly is my order shipped?" },
    a: {
      nl: "Ik pak en verstuur elke bestelling zelf, zo snel mogelijk nadat je betaling binnen is.",
      en: "I pack and ship every order myself, as soon as possible after your payment has arrived.",
    },
  },
  {
    q: { nl: "Hoe bewaar ik de producten?", en: "How should I store the products?" },
    a: { nl: "Bewaarinformatie staat op elke productpagina en op de verpakking." },
  },
  {
    q: { nl: "Kan ik mijn bestelling retourneren?", en: "Can I return my order?" },
    a: { nl: "Zie de pagina Verzending en retour voor alle informatie." },
  },
  {
    q: { nl: "Ik heb een andere vraag.", en: "I have another question." },
    a: { nl: "Neem contact met me op via de contactpagina." },
  },
];

function Faq() {
  const tr = useTr();
  return (
    <PageShell
      title={tr({ nl: "Veelgestelde vragen", en: "FAQ" })}
      intro={tr({
        nl: "Antwoorden op de meest gestelde vragen.",
        en: "Answers to the most common questions.",
      })}
    >
      <Accordion type="single" collapsible>
        {items.map((item, i) => (
          <AccordionItem key={i} value={`q-${i}`}>
            <AccordionTrigger className="text-left text-lg">{tr(item.q)}</AccordionTrigger>
            <AccordionContent className="text-base text-muted-foreground">
              {tr(item.a)}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </PageShell>
  );
}
