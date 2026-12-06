import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/seo";

import { PageShell } from "@/components/site/PageShell";
import { site } from "@/content/site";
import { useTr } from "@/lib/i18n";

export const Route = createFileRoute("/contact")({
  head: () =>
    pageHead({
      title: "Contact | ANET",
      description: "Vragen over een bestelling of over mijn kruiden? Neem contact op met ANET.",
      path: "/contact",
    }),
  component: Contact,
});

function Contact() {
  const tr = useTr();
  const rows = [
    {
      label: "E-mail",
      value: site.email ? <a href={`mailto:${site.email}`}>{site.email}</a> : null,
    },
    { label: tr({ nl: "Telefoon", en: "Phone" }), value: site.phone || null },
    { label: tr({ nl: "Adres", en: "Address" }), value: site.address || null },
    { label: "KvK", value: site.kvk || null },
  ].filter((r) => r.value);
  return (
    <PageShell
      title="Contact"
      intro={tr({
        nl: "Een vraag over een product of je bestelling? Stuur me een bericht.",
        en: "A question about a product or your order? Send me a message.",
      })}
    >
      {rows.length > 0 ? (
        <dl className="grid gap-8 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label}>
              <dt className="square-mark text-sm font-medium">{r.label}</dt>
              <dd className="mt-2">{r.value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p>
          {tr({
            nl: "Mijn contactgegevens staan hier binnenkort.",
            en: "My contact details will be listed here soon.",
          })}
        </p>
      )}
    </PageShell>
  );
}
