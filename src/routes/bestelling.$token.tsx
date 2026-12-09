import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { formatPrice } from "@/lib/format";
import { useLang, useTr } from "@/lib/i18n";
import { fetchPaymentInfo, refreshPaymentStatus, startPayment } from "@/lib/shop";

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
  const { lang } = useLang();
  const queryClient = useQueryClient();
  const info = useQuery({
    queryKey: ["payment-info", token],
    queryFn: () => fetchPaymentInfo(token),
  });
  const open = info.data?.status === "aangemaakt";
  const started = open && info.data?.payment_provider === "mollie";

  // Terug van Mollie: de server haalt de status zelf op. Zolang de betaling nog loopt, blijven
  // we kijken; is hij gelukt, dan laden we de bestelling opnieuw.
  const status = useQuery({
    queryKey: ["payment-status", token],
    queryFn: () => refreshPaymentStatus(token),
    enabled: started,
    refetchInterval: (q) => {
      const s = q.state.data?.paymentStatus;
      return s === "open" || s === "pending" || s === "authorized" ? 4000 : false;
    },
  });
  const orderStatus = status.data?.orderStatus;
  useEffect(() => {
    if (orderStatus && orderStatus !== "aangemaakt") {
      void queryClient.invalidateQueries({ queryKey: ["payment-info", token] });
    }
  }, [orderStatus, queryClient, token]);

  const pay = useMutation({
    mutationFn: () => startPayment(token, lang),
    onSuccess: (result) => {
      if (result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else void queryClient.invalidateQueries({ queryKey: ["payment-info", token] });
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
  const cancelled = o.status === "geannuleerd";
  const paymentStatus = started ? status.data?.paymentStatus : null;
  const checking =
    started &&
    (status.isPending || ["open", "pending", "authorized"].includes(paymentStatus ?? ""));
  const failed = started && ["canceled", "failed", "expired"].includes(paymentStatus ?? "");

  const title = cancelled
    ? tr({ nl: "Bestelling geannuleerd", en: "Order cancelled" })
    : !open
      ? tr({ nl: `Bedankt, ${o.first_name}!`, en: `Thank you, ${o.first_name}!` })
      : checking
        ? tr({ nl: "Even geduld…", en: "One moment…" })
        : failed
          ? tr({ nl: "Betaling niet gelukt", en: "Payment not completed" })
          : tr({ nl: "Nog even betalen", en: "Almost done" });

  const text = cancelled
    ? tr({
        nl: "Deze bestelling is geannuleerd, omdat de betaling niet is afgerond. Heb je toch betaald? Neem dan contact met me op.",
        en: "This order was cancelled because the payment was not completed. Paid anyway? Please contact me.",
      })
    : !open
      ? tr({
          nl: "Je betaling is binnen. Je krijgt een bevestiging per mail, en ik pak je bestelling zo snel mogelijk in.",
          en: "Your payment is in. You'll get a confirmation by email, and I'll pack your order as soon as possible.",
        })
      : checking
        ? tr({
            nl: "Ik wacht op de bevestiging van je betaling. Dit duurt meestal maar een paar seconden; deze pagina werkt zichzelf bij.",
            en: "Waiting for your payment to be confirmed. This usually takes a few seconds; this page updates by itself.",
          })
        : failed
          ? tr({
              nl: "Je betaling is geannuleerd, mislukt of verlopen. Je bestelling staat nog klaar: probeer het gerust opnieuw.",
              en: "Your payment was cancelled, failed or expired. Your order is still waiting: feel free to try again.",
            })
          : tr({
              nl: "Je bestelling staat klaar. Rond de betaling af, dan pak ik hem zo snel mogelijk voor je in.",
              en: "Your order is ready. Complete the payment and I'll pack it as soon as possible.",
            });

  return (
    <Shell>
      <p className="square-mark text-sm font-medium">
        {tr({ nl: "Bestelnummer", en: "Order number" })} {o.order_number}
      </p>
      <h1 className="display mt-4 text-5xl sm:text-7xl">{title}</h1>
      <p className="mt-6 max-w-2xl text-lg">{text}</p>

      {o.is_test && (
        <p className="mt-4 max-w-2xl border-l-4 border-oak bg-cream px-4 py-3 text-sm">
          {tr({
            nl: "Dit is een testbestelling: er wordt geen echt geld betaald.",
            en: "This is a test order: no real money is charged.",
          })}
        </p>
      )}

      {open && !checking && (
        <section className="mt-10 max-w-xl">
          <button
            type="button"
            className="btn btn-dark"
            disabled={pay.isPending}
            onClick={() => pay.mutate()}
          >
            {pay.isPending
              ? tr({ nl: "Betaalpagina openen…", en: "Opening payment page…" })
              : failed
                ? tr({ nl: "Opnieuw betalen", en: "Try again" })
                : tr({
                    nl: `Betaal ${formatPrice(o.total_cents)}`,
                    en: `Pay ${formatPrice(o.total_cents)}`,
                  })}
          </button>
          <p className="mt-3 text-sm text-muted-foreground">
            {tr({
              nl: "Je betaalt veilig via Mollie, met iDEAL of een andere betaalmethode.",
              en: "You pay securely via Mollie, with iDEAL or another payment method.",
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
          {pay.error && (
            <p
              role="alert"
              className="mt-4 border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              {tr({
                nl: "De betaalpagina kan nu niet worden geopend. Probeer het zo nog eens.",
                en: "The payment page cannot be opened right now. Please try again shortly.",
              })}
            </p>
          )}
        </section>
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

function payBefore(iso: string, lang: "nl" | "en") {
  return new Date(iso).toLocaleDateString(lang === "nl" ? "nl-NL" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Amsterdam",
  });
}
