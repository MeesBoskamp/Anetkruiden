import { useMutation } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type FormEvent, type ReactNode } from "react";

import { ProductMedia } from "@/components/site/ProductMedia";
import { Turnstile, type TurnstileHandle } from "@/components/site/Turnstile";
import { createMollieCheckout } from "@/lib/checkout.functions";
import { findProduct, useCatalog } from "@/lib/catalog";
import { useCart } from "@/lib/cart";
import { formatPrice } from "@/lib/format";
import { useLang, useTr } from "@/lib/i18n";
import { checkoutError, placeOrder, shippingFor, useShopSettings } from "@/lib/shop";

export const Route = createFileRoute("/afrekenen")({
  // Winkelmand en instellingen staan in de browser.
  ssr: false,
  head: () => ({
    meta: [{ title: "Afrekenen | ANET" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: Afrekenen,
});

const fieldClass =
  "w-full border border-ink/40 bg-white px-3 py-2.5 text-base outline-none focus:border-ink focus:ring-1 focus:ring-ink";

const EMPTY = {
  email: "",
  first_name: "",
  last_name: "",
  phone: "",
  street: "",
  house_number: "",
  house_number_addition: "",
  postal_code: "",
  city: "",
  customer_note: "",
  payer_name: "",
};
type Form = typeof EMPTY;

function Afrekenen() {
  const tr = useTr();
  const createCheckout = useServerFn(createMollieCheckout);
  const catalog = useCatalog();
  const cart = useCart();
  const { settings, loading } = useShopSettings();
  const [form, setForm] = useState<Form>(EMPTY);
  const [website, setWebsite] = useState("");
  const [agree, setAgree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { lang } = useLang();
  const turnstile = useRef<TurnstileHandle>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const siteKey = settings.turnstile_site_key;

  const lines = cart.items.flatMap((i) => {
    const product = findProduct(catalog, i.slug);
    return product ? [{ product, qty: i.qty }] : [];
  });
  const shipping = shippingFor(cart.subtotalCents, settings);
  const total = cart.subtotalCents + shipping;
  // Producten uit de reservelijst (zonder database-id) kunnen niet besteld worden.
  const orderable = lines.length > 0 && lines.every((l) => l.product.id);

  const order = useMutation({
    mutationFn: async () => {
      const token = await placeOrder(
        {
          ...form,
          phone: form.phone || undefined,
          house_number_addition: form.house_number_addition || undefined,
          customer_note: form.customer_note || undefined,
          payer_name: form.payer_name || undefined,
        },
        lines.map((l) => ({ product_id: l.product.id!, quantity: l.qty })),
        website,
        turnstileToken,
      );
      const payment = await createCheckout({
        data: { token, origin: window.location.origin },
      });
      return payment.checkoutUrl;
    },
    onSuccess: (checkoutUrl) => {
      cart.clear();
      cart.setOpen(false);
      window.location.assign(checkoutUrl);
    },
    onError: (err) => {
      setError(checkoutError(err));
      // Een Turnstile-code is maar één keer geldig.
      turnstile.current?.reset();
    },
  });

  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!agree) {
      setError(
        tr({
          nl: "Ga akkoord met de algemene voorwaarden om te bestellen.",
          en: "Please accept the terms and conditions to order.",
        }),
      );
      return;
    }
    order.mutate();
  }

  if (lines.length === 0) {
    return (
      <Shell title={tr({ nl: "Afrekenen", en: "Checkout" })}>
        <p className="text-lg">{tr({ nl: "Je winkelmand is leeg.", en: "Your cart is empty." })}</p>
        <Link to="/shop" className="btn btn-dark mt-6">
          {tr({ nl: "Bekijk de producten", en: "See the products" })}
        </Link>
      </Shell>
    );
  }

  return (
    <Shell title={tr({ nl: "Afrekenen", en: "Checkout" })}>
      {!loading && !settings.ordering_enabled && (
        <p className="mb-8 border-l-4 border-oak bg-cream px-4 py-3 text-sm">
          {tr({
            nl: "Bestellen is nog niet geopend. Alleen een beheerder kan nu een proefbestelling plaatsen.",
            en: "Ordering is not open yet.",
          })}
        </p>
      )}
      <form onSubmit={submit} className="grid gap-12 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-10">
          <fieldset className="space-y-4">
            <legend className="mb-4 font-display text-3xl font-extrabold uppercase">
              {tr({ nl: "Je gegevens", en: "Your details" })}
            </legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={tr({ nl: "Voornaam", en: "First name" })} required>
                <input
                  required
                  autoComplete="given-name"
                  value={form.first_name}
                  onChange={set("first_name")}
                  className={fieldClass}
                />
              </Input>
              <Input label={tr({ nl: "Achternaam", en: "Last name" })} required>
                <input
                  required
                  autoComplete="family-name"
                  value={form.last_name}
                  onChange={set("last_name")}
                  className={fieldClass}
                />
              </Input>
            </div>
            <Input label="E-mail" required>
              <input
                required
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={set("email")}
                className={fieldClass}
              />
            </Input>
            <Input label={tr({ nl: "Telefoon (optioneel)", en: "Phone (optional)" })}>
              <input
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={set("phone")}
                className={fieldClass}
              />
            </Input>
          </fieldset>

          <fieldset className="space-y-4">
            <legend className="mb-4 font-display text-3xl font-extrabold uppercase">
              {tr({ nl: "Bezorgadres", en: "Delivery address" })}
            </legend>
            <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
              <Input label={tr({ nl: "Postcode", en: "Postcode" })} required>
                <input
                  required
                  autoComplete="postal-code"
                  pattern="\s*[1-9][0-9]{3}\s*[a-zA-Z]{2}\s*"
                  title="1234 AB"
                  value={form.postal_code}
                  onChange={set("postal_code")}
                  className={fieldClass}
                />
              </Input>
              <Input label={tr({ nl: "Plaats", en: "City" })} required>
                <input
                  required
                  autoComplete="address-level2"
                  value={form.city}
                  onChange={set("city")}
                  className={fieldClass}
                />
              </Input>
            </div>
            <div className="grid gap-4 sm:grid-cols-[2fr_1fr_1fr]">
              <Input label={tr({ nl: "Straat", en: "Street" })} required>
                <input
                  required
                  autoComplete="address-line1"
                  value={form.street}
                  onChange={set("street")}
                  className={fieldClass}
                />
              </Input>
              <Input label={tr({ nl: "Huisnummer", en: "Number" })} required>
                <input
                  required
                  value={form.house_number}
                  onChange={set("house_number")}
                  className={fieldClass}
                />
              </Input>
              <Input label={tr({ nl: "Toevoeging", en: "Addition" })}>
                <input
                  value={form.house_number_addition}
                  onChange={set("house_number_addition")}
                  className={fieldClass}
                />
              </Input>
            </div>
            <p className="text-sm text-muted-foreground">
              {tr({
                nl: "Ik verzend voorlopig alleen binnen Nederland.",
                en: "For now I only ship within the Netherlands.",
              })}
            </p>
            <Input label={tr({ nl: "Opmerking (optioneel)", en: "Note (optional)" })}>
              <textarea
                rows={3}
                maxLength={1000}
                value={form.customer_note}
                onChange={set("customer_note")}
                className={fieldClass}
              />
            </Input>
            <Input
              label={tr({
                nl: "Betaal je vanaf een rekening op een andere naam? (optioneel)",
                en: "Paying from an account in another name? (optional)",
              })}
            >
              <input
                maxLength={100}
                value={form.payer_name}
                onChange={set("payer_name")}
                className={fieldClass}
              />
              <span className="block text-sm text-muted-foreground">
                {tr({
                  nl: "Vul dan de naam op die bankrekening in, dan herken ik je betaling.",
                  en: "Then enter the name on that bank account so I can recognise your payment.",
                })}
              </span>
            </Input>
            {/* Onzichtbaar veld tegen spambots. */}
            <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Website
                <input
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </label>
            </div>
          </fieldset>
        </div>

        <aside className="h-fit space-y-5 border border-ink p-6 lg:sticky lg:top-28">
          <h2 className="font-display text-3xl font-extrabold uppercase">
            {tr({ nl: "Je bestelling", en: "Your order" })}
          </h2>
          <ul className="divide-y divide-border">
            {lines.map(({ product, qty }) => (
              <li key={product.slug} className="flex items-center gap-4 py-3">
                <ProductMedia product={product} className="size-14 shrink-0" />
                <span className="flex-1">
                  {tr(product.name)}
                  <span className="block text-sm text-muted-foreground">{qty}×</span>
                </span>
                <span>{formatPrice(product.priceCents * qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-border pt-4">
            <Row label={tr({ nl: "Subtotaal", en: "Subtotal" })}>
              {formatPrice(cart.subtotalCents)}
            </Row>
            <Row label={tr({ nl: "Verzendkosten", en: "Shipping" })}>
              {shipping === 0 ? tr({ nl: "Gratis", en: "Free" }) : formatPrice(shipping)}
            </Row>
            <Row label={tr({ nl: "Totaal (incl. btw)", en: "Total (incl. VAT)" })} strong>
              {formatPrice(total)}
            </Row>
          </dl>
          {settings.free_shipping_from_cents != null && shipping > 0 && (
            <p className="text-sm text-muted-foreground">
              {tr({
                nl: `Gratis verzending vanaf ${formatPrice(settings.free_shipping_from_cents)}.`,
                en: `Free shipping from ${formatPrice(settings.free_shipping_from_cents)}.`,
              })}
            </p>
          )}
          <p className="text-sm">
            {tr({
              nl: "Je gaat nu naar de beveiligde testomgeving van Mollie. Daar kun je de beschikbare betaalmethoden gebruiken; er worden nog geen echte betalingen uitgevoerd.",
              en: "You'll now go to Mollie's secure test environment. No real payments are taken yet.",
            })}
          </p>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
              className="mt-1"
            />
            <span>
              {tr({ nl: "Ik ga akkoord met de ", en: "I accept the " })}
              <Link to="/algemene-voorwaarden" target="_blank" className="underline">
                {tr({ nl: "algemene voorwaarden", en: "terms and conditions" })}
              </Link>
              .
            </span>
          </label>
          {siteKey && (
            <Turnstile
              ref={turnstile}
              siteKey={siteKey}
              language={lang}
              onToken={setTurnstileToken}
            />
          )}
          {error && (
            <p role="alert" className="border border-destructive/40 bg-destructive/5 p-3 text-sm">
              {error}
            </p>
          )}
          {!orderable && (
            <p role="alert" className="text-sm text-muted-foreground">
              {tr({
                nl: "De producten konden niet worden geladen. Ververs de pagina en probeer het opnieuw.",
                en: "The products could not be loaded. Refresh the page and try again.",
              })}
            </p>
          )}
          <button
            type="submit"
            disabled={order.isPending || !orderable || Boolean(siteKey && !turnstileToken)}
            className="btn btn-dark w-full disabled:cursor-not-allowed disabled:opacity-50"
          >
            {order.isPending
              ? tr({ nl: "Mollie-checkout voorbereiden…", en: "Preparing Mollie Checkout…" })
              : tr({ nl: "Bestellen en betalen met Mollie", en: "Order and pay with Mollie" })}
          </button>
        </aside>
      </form>
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
      <h1 className="display mb-12 text-6xl sm:text-8xl">{title}</h1>
      {children}
    </div>
  );
}

function Input({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-semibold">
        {label}
        {required && <span className="ml-0.5 text-brand-deep">*</span>}
      </span>
      {children}
    </label>
  );
}

function Row({
  label,
  strong,
  children,
}: {
  label: string;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "pt-2 text-lg font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
