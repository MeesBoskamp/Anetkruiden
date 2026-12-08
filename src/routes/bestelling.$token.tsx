import { useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check, Copy } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";

import { createMollieCheckout } from "@/lib/checkout.functions";
import { formatPrice } from "@/lib/format";
import { useTr } from "@/lib/i18n";
import { fetchPaymentInfo, formatIban } from "@/lib/shop";

export const Route = createFileRoute("/bestelling/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Je bestelling | ANET" },
      { name: "robots", content: "noindex, nofollow" },
      // De link bevat een geheime code: niet doorgeven aan andere sites.
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Bestelling,
});

function Bestelling() {
  const { token } = Route.useParams();
  const tr = useTr();
  const createCheckout = useServerFn(createMollieCheckout);
  const info = useQuery({
    queryKey: ["payment-info", token],
    queryFn: () => fetchPaymentInfo(token),
    // Na de terugkeer van Mollie verschijnt een gewijzigde betaalstatus zo automatisch.
    refetchInterval: 10_000,
  });
  const mollie = useMutation({
    mutationFn: async () => {
      const result = await createCheckout({ data: { token, origin: window.location.origin } });
      window.location.assign(result.checkoutUrl);
    },
  });

  if (info.isPending) {
    return (
      <Shell>
        <p className="text-muted-foreground">{tr({ nl: "Laden…", en: "Loading…" })}</p>
      </Shell>
    );
  }
  if (info.error || !info.data) {
    return (
      <Shell>
        <h1 className="display text-5xl sm:text-7xl">
          {tr({ nl: "Bestelling niet gevonden", en: "Order not found" })}
        </h1>
        <p className="mt-6 text-lg">
          {tr({
            nl: "Controleer de link, of neem contact met me op met je bestelnummer.",
            en: "Check the link, or contact me with your order number.",
          })}
        </p>
        <Link to="/contact" className="btn btn-dark mt-8">
          Contact
        </Link>
      </Shell>
    );
  }

  const o = info.data;
  const open = o.status === "aangemaakt";
  const cancelled = o.status === "geannuleerd";
  const mollieOrder = o.payment_provider === "mollie";

  return (
    <Shell>
      <p className="square-mark text-sm font-medium">
        {tr({ nl: "Bestelnummer", en: "Order number" })} {o.order_number}
      </p>
      <h1 className="display mt-4 text-5xl sm:text-7xl">
        {cancelled
          ? mollieOrder
            ? tr({ nl: "Betaling niet voltooid", en: "Payment not completed" })
            : tr({ nl: "Bestelling geannuleerd", en: "Order cancelled" })
          : open && mollieOrder
            ? tr({ nl: "Betaling wordt gecontroleerd", en: "Checking your payment" })
            : open
              ? tr({ nl: `Bedankt, ${o.first_name}!`, en: `Thank you, ${o.first_name}!` })
              : tr({ nl: "Betaling ontvangen", en: "Payment received" })}
      </h1>
      <p className="mt-6 max-w-2xl text-lg">
        {cancelled
          ? mollieOrder
            ? tr({
                nl: "De Mollie-betaling is mislukt, geannuleerd of verlopen. De gereserveerde voorraad is vrijgegeven. Heb je toch betaald? Neem dan contact met me op.",
                en: "The Mollie payment failed, was cancelled or expired. Your reserved stock has been released. Paid anyway? Please contact me.",
              })
            : tr({
                nl: "Deze bestelling is geannuleerd. Neem contact met me op als dit niet klopt.",
                en: "This order was cancelled. Contact me if this is not right.",
              })
          : open
            ? mollieOrder
              ? tr({
                  nl: "Mollie heeft je betaling nog niet definitief bevestigd. Deze pagina werkt zichzelf bij. Je kunt ook opnieuw naar de beveiligde Mollie-checkout gaan.",
                  en: "Mollie has not finally confirmed your payment yet. This page refreshes automatically. You can also return to Mollie's secure checkout.",
                })
              : tr({
                  nl: "Je bestelling staat klaar. Betaal hieronder, dan pak ik hem zo snel mogelijk voor je in.",
                  en: "Your order is ready. Pay below and I'll pack it as soon as possible.",
                })
            : tr({
                nl: "Je betaling is binnen. Ik pak je bestelling zo snel mogelijk in en verstuur hem.",
                en: "Your payment is in. I'll pack and ship your order as soon as possible.",
              })}
      </p>

      {open && mollieOrder && (
        <section className="mt-12 max-w-xl border border-ink p-6">
          <h2 className="font-display text-3xl font-extrabold uppercase">
            {tr({ nl: "Betalen met Mollie", en: "Pay with Mollie" })}
          </h2>
          <p className="mt-3">
            {tr({
              nl: "Gebruik de knop om je openstaande testbetaling bij Mollie te openen. Dezelfde bestelling en hetzelfde bedrag worden opnieuw gebruikt.",
              en: "Use the button to open your pending Mollie test payment. The same order and amount are reused.",
            })}
          </p>
          <button
            type="button"
            className="btn btn-dark mt-6"
            disabled={mollie.isPending}
            onClick={() => mollie.mutate()}
          >
            {mollie.isPending
              ? tr({ nl: "Mollie openen…", en: "Opening Mollie…" })
              : tr({ nl: "Naar Mollie", en: "Go to Mollie" })}
          </button>
          {mollie.error && (
            <p role="alert" className="mt-4 border border-destructive/40 bg-destructive/5 p-3 text-sm">
              {tr({
                nl: "Mollie kan nu niet worden geopend. Probeer het zo nog eens.",
                en: "Mollie cannot be opened right now. Please try again shortly.",
              })}
            </p>
          )}
        </section>
      )}

      {open && !mollieOrder && (
        <p className="mt-4 max-w-2xl border-l-4 border-oak bg-cream px-4 py-3 text-sm">
          {tr({
            nl: "Je krijgt ook een mail met deze gegevens en een link naar deze pagina. Niets ontvangen? Kijk dan even in je spam.",
            en: "You'll also receive an email with these details and a link to this page. Nothing received? Check your spam folder.",
          })}
          {o.pay_before && (
            <>
              {" "}
              {tr({
                nl: `Betaal graag vóór ${payBefore(o.pay_before, "nl")}; daarna vervalt de bestelling.`,
                en: `Please pay before ${payBefore(o.pay_before, "en")}; after that the order expires.`,
              })}
            </>
          )}
        </p>
      )}

      {open && !mollieOrder && (
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {o.tikkie_url && (
            <section className="border border-ink p-6">
              <h2 className="font-display text-3xl font-extrabold uppercase">
                {tr({ nl: "Betalen met Tikkie", en: "Pay with Tikkie" })}
              </h2>
              <p className="mt-3">
                {tr({
                  nl: "Betaal met iDEAL in je eigen bank-app. Zo werkt het:",
                  en: "Pay with iDEAL in your own banking app. Here's how:",
                })}
              </p>
              <ol className="mt-4 list-decimal space-y-2 pl-5">
                <li>
                  {tr({
                    nl: "Scan de QR-code met je telefoon, of tik op de knop.",
                    en: "Scan the QR code with your phone, or tap the button.",
                  })}
                </li>
                <li>
                  {tr({ nl: "Vul precies dit bedrag in: ", en: "Enter exactly this amount: " })}
                  <strong>{formatPrice(o.total_cents)}</strong>
                </li>
                <li>
                  {tr({
                    nl: "Kies je bank en rond de betaling af.",
                    en: "Choose your bank and complete the payment.",
                  })}
                </li>
              </ol>
              <div className="mt-6 flex flex-col items-center gap-5 sm:flex-row sm:items-end">
                <div className="hidden bg-white p-3 sm:block">
                  <QRCodeSVG
                    value={o.tikkie_url}
                    size={168}
                    marginSize={0}
                    title={tr({ nl: "QR-code voor Tikkie", en: "QR code for Tikkie" })}
                  />
                </div>
                <a
                  href={o.tikkie_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn btn-dark w-full sm:w-auto"
                >
                  {tr({ nl: "Open Tikkie", en: "Open Tikkie" })}
                </a>
              </div>
              <p className="mt-5 text-sm text-muted-foreground">
                {tr({
                  nl: `In Tikkie kun je geen kenmerk invullen. Ik koppel je betaling aan bestelling ${o.reference} via de naam op je bankrekening (${o.payer_name ?? `${o.first_name} ${o.last_name}`}) en het bedrag. Betaal je toch vanaf een andere rekening, stuur me dan even een berichtje.`,
                  en: `Tikkie has no field for a reference. I match your payment to order ${o.reference} by the name on your bank account (${o.payer_name ?? `${o.first_name} ${o.last_name}`}) and the amount. Paying from another account? Just send me a message.`,
                })}
              </p>
            </section>
          )}

          <section className="border border-ink p-6">
            <h2 className="font-display text-3xl font-extrabold uppercase">
              {o.tikkie_url
                ? tr({ nl: "Of: overmaken", en: "Or: bank transfer" })
                : tr({ nl: "Overmaken", en: "Bank transfer" })}
            </h2>
            {o.iban ? (
              <>
                <p className="mt-3">
                  {tr({
                    nl: "Maak het bedrag over en vermeld het betalingskenmerk, dan koppel ik je betaling aan je bestelling.",
                    en: "Transfer the amount and include the payment reference so I can match your payment.",
                  })}
                </p>
                <dl className="mt-5 space-y-3">
                  <CopyRow
                    label={tr({ nl: "Bedrag", en: "Amount" })}
                    value={formatPrice(o.total_cents)}
                    copy={(o.total_cents / 100).toFixed(2).replace(".", ",")}
                  />
                  <CopyRow
                    label="IBAN"
                    value={formatIban(o.iban)}
                    copy={o.iban.replace(/\s+/g, "")}
                  />
                  {o.account_name && (
                    <CopyRow
                      label={tr({ nl: "Ten name van", en: "Account name" })}
                      value={o.account_name}
                    />
                  )}
                  <CopyRow
                    label={tr({ nl: "Betalingskenmerk", en: "Payment reference" })}
                    value={o.reference}
                    strong
                  />
                </dl>
              </>
            ) : (
              <p className="mt-3">
                {tr({
                  nl: `Ik stuur je de betaalgegevens. Vermeld bij betalen je bestelnummer ${o.reference}.`,
                  en: `I'll send you the payment details. Please mention order number ${o.reference}.`,
                })}
              </p>
            )}
          </section>
        </div>
      )}

      <section className="mt-12 max-w-xl">
        <h2 className="font-display text-3xl font-extrabold uppercase">
          {tr({ nl: "Je bestelling", en: "Your order" })}
        </h2>
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {o.items.map((i) => (
            <li key={i.name} className="flex justify-between gap-4 py-3">
              <span>
                {i.quantity}× {i.name}
              </span>
              <span>{formatPrice(i.unit_price_cents * i.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1">
          <div className="flex justify-between">
            <dt>{tr({ nl: "Verzendkosten", en: "Shipping" })}</dt>
            <dd>
              {o.shipping_cents === 0
                ? tr({ nl: "Gratis", en: "Free" })
                : formatPrice(o.shipping_cents)}
            </dd>
          </div>
          <div className="flex justify-between text-lg font-semibold">
            <dt>{tr({ nl: "Totaal", en: "Total" })}</dt>
            <dd>{formatPrice(o.total_cents)}</dd>
          </div>
        </dl>
      </section>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto max-w-[1100px] px-4 pb-16 pt-16 sm:px-6 sm:pt-24">{children}</div>;
}

function CopyRow({
  label,
  value,
  copy,
  strong,
}: {
  label: string;
  value: string;
  copy?: string;
  strong?: boolean;
}) {
  const tr = useTr();
  const [done, setDone] = useState(false);
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(copy ?? value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* kopiëren niet toegestaan: de klant kan de tekst zelf selecteren */
    }
  }
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
      <div>
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className={strong ? "font-mono text-lg font-semibold" : "font-mono"}>{value}</dd>
      </div>
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex items-center gap-1 text-sm font-semibold"
        aria-label={tr({ nl: `${label} kopiëren`, en: `Copy ${label}` })}
      >
        {done ? <Check className="size-4" /> : <Copy className="size-4" />}
        {done ? tr({ nl: "Gekopieerd", en: "Copied" }) : tr({ nl: "Kopieer", en: "Copy" })}
      </button>
    </div>
  );
}

function payBefore(iso: string, lang: "nl" | "en") {
  return new Date(iso).toLocaleDateString(lang === "nl" ? "nl-NL" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Amsterdam",
  });
}
