import { createFileRoute, Link, notFound } from "@tanstack/react-router";

import { AddToCart } from "@/components/site/AddToCart";
import { BagAnimation } from "@/components/site/BagAnimation";
import { ProductCard } from "@/components/site/ProductCard";
import { ProductMedia } from "@/components/site/ProductMedia";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { ProductLabels, ProductPrice } from "@/components/site/ProductPrice";
import { catalogQuery, findProduct, isSoldOut, useCatalog } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { useTr } from "@/lib/i18n";
import { absoluteUrl, jsonLd, metaDescription, pageHead, SITE_URL } from "@/lib/seo";

export const Route = createFileRoute("/producten/$slug")({
  loader: async ({ params, context }) => {
    const catalog = await context.queryClient.ensureQueryData(catalogQuery);
    const product = findProduct(catalog.products, params.slug);
    if (!product) throw notFound();
    return { product };
  },
  head: ({ loaderData }) => {
    const product = loaderData?.product;
    if (!product) return {};
    const title = product.seoTitle ?? `${product.name.nl} | ANET`;
    const description = metaDescription(product.seoDescription ?? product.short.nl);
    const path = `/producten/${product.slug}`;
    const images = (product.images ?? []).map((im) => absoluteUrl(im.src));
    const head = pageHead({
      title,
      description,
      path,
      image: product.images?.[0]?.src,
      imageAlt: product.images?.[0]?.alt.nl,
      type: "product",
    });
    return {
      ...head,
      scripts: [
        jsonLd({
          "@context": "https://schema.org",
          "@type": "Product",
          name: product.name.nl,
          description,
          url: absoluteUrl(path),
          ...(images.length ? { image: images } : {}),
          ...(product.id ? { sku: product.id } : {}),
          brand: { "@type": "Brand", name: "ANET" },
          offers: {
            "@type": "Offer",
            url: absoluteUrl(path),
            priceCurrency: "EUR",
            price: (product.priceCents / 100).toFixed(2),
            itemCondition: "https://schema.org/NewCondition",
            availability: isSoldOut(product)
              ? "https://schema.org/OutOfStock"
              : "https://schema.org/InStock",
            seller: { "@id": `${SITE_URL}/#organization` },
          },
        }),
        jsonLd({
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
            { "@type": "ListItem", position: 2, name: "Shop", item: absoluteUrl("/shop") },
            { "@type": "ListItem", position: 3, name: product.name.nl, item: absoluteUrl(path) },
          ],
        }),
      ],
    };
  },
  component: ProductPage,
});

const FACT_COLS = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
} as const;

function ProductPage() {
  const { product: loaded } = Route.useLoaderData();
  const tr = useTr();
  const { add } = useCart();
  const catalog = useCatalog();
  // Actuele gegevens (bijv. voorraad) uit de catalogus; de loader-versie als terugval.
  const product = findProduct(catalog, loaded.slug) ?? loaded;
  const current = product;
  const name = tr(product.name);
  const others = catalog.filter((p) => p.slug !== product.slug);
  const soldOut = isSoldOut(current);
  const details = [
    { l: { nl: "Ingrediënten", en: "Ingredients" }, v: product.ingredients },
    { l: { nl: "Allergenen", en: "Allergens" }, v: product.allergens },
    { l: { nl: "Herkomst", en: "Origin" }, v: product.origin },
    { l: { nl: "Bewaren", en: "Storage" }, v: product.storage },
    { l: { nl: "Verpakking", en: "Packaging" }, v: product.packaging },
  ].filter((row) => row.v);

  return (
    <article className="pb-24 lg:pb-0">
      {/* 1. Hero */}
      <section className="mx-auto grid max-w-[1600px] gap-10 px-4 pt-8 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:pt-14">
        {product.animation ? (
          // Met animatie: de zak bovenaan, alle productfoto's eronder.
          <div>
            <BagAnimation
              kind={product.animation.kind}
              labels={product.animation.labels}
              className="aspect-[4/5] bg-cream sm:aspect-square"
            />
            {product.images && product.images.length > 0 && (
              <div className={`mt-3 grid gap-3 ${product.images.length > 1 ? "grid-cols-2" : ""}`}>
                {product.images.map((_, i) => (
                  <div key={i} className="aspect-square bg-cream">
                    <ProductMedia product={product} image={i} />
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="aspect-square bg-cream">
              <ProductMedia product={product} />
            </div>
            {product.images && product.images.length > 1 && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {product.images.slice(1).map((_, i) => (
                  <div key={i} className="aspect-square bg-cream">
                    <ProductMedia product={product} image={i + 1} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div
          className={`flex flex-col justify-center gap-6 py-4 lg:py-16 ${product.animation ? "lg:sticky lg:top-24 lg:self-start" : ""}`}
        >
          <nav aria-label="Broodkruimels" className="text-sm text-muted-foreground">
            <Link to="/shop" className="hover:underline">
              Shop
            </Link>
            <span className="mx-2">/</span>
            <span>{name}</span>
          </nav>
          <ProductLabels product={current} />
          <h1 className="display text-5xl sm:text-6xl xl:text-7xl [overflow-wrap:anywhere]">
            {name}
          </h1>
          {product.tagline && <p className="text-xl">{tr(product.tagline)}</p>}
          <p className="text-muted-foreground">{tr(product.short)}</p>
          <ProductPrice product={current} className="text-2xl" />
          <div className="max-w-md">
            <AddToCart product={current} />
            <p className="mt-3 text-sm text-muted-foreground">
              {tr({
                nl: "Verzending binnen Nederland. Bestellen is nog niet mogelijk: de webshop is in opbouw.",
                en: "Shipping within the Netherlands. Ordering is not yet possible: the shop is under construction.",
              })}
            </p>
          </div>
        </div>
      </section>

      {/* 2. Kerngetallen */}
      {product.facts.length > 0 && (
        <section
          aria-label={tr({ nl: "Kerngegevens", en: "Key facts" })}
          className="mx-auto mt-20 max-w-[1600px] px-4 sm:px-6"
        >
          <dl
            className={`grid grid-cols-2 border-y border-ink ${FACT_COLS[Math.min(product.facts.length, 4) as 1 | 2 | 3 | 4]}`}
          >
            {product.facts.map((f, i) => (
              <div key={i} className="border-border p-6 md:border-r md:last:border-r-0">
                <dt className="text-sm text-muted-foreground">{tr(f.label)}</dt>
                <dd className="display mt-1 text-3xl">{tr(f.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* 3. Verhaal */}
      {product.story.length > 0 && (
        <section className="mx-auto mt-28 grid max-w-[1600px] gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="display text-5xl sm:text-6xl">
            {tr({ nl: "Het verhaal van dit product", en: "The story of this product" })}
          </h2>
          <div className="max-w-2xl space-y-5 text-lg">
            {product.story.map((para, i) => (
              <p key={i}>{tr(para)}</p>
            ))}
          </div>
        </section>
      )}

      {/* 3b. Inhoud van het pakket */}
      {product.contents && product.contents.length > 0 && (
        <section className="mx-auto mt-28 grid max-w-[1600px] gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="display text-5xl sm:text-6xl">
            {tr({ nl: "Inhoud van het pakket", en: "What's in the kit" })}
          </h2>
          <ul className="max-w-2xl border-t border-ink">
            {product.contents.map((c, i) => (
              <li
                key={i}
                className="grid grid-cols-[6rem_1fr] items-baseline gap-4 border-b border-border py-4 text-lg"
              >
                <span className="display text-2xl normal-case text-brand-deep">{c.amount}</span>
                <span>{tr(c.item)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3c. Over het hoofdingrediënt */}
      {product.about && (
        <section className="mt-28 bg-ink text-white">
          <div className="mx-auto grid max-w-[1600px] gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
            <h2 className="display text-5xl text-calendula sm:text-6xl">
              {tr(product.about.title)}
            </h2>
            <div className="max-w-2xl space-y-5 text-lg">
              {product.about.body.map((para, i) => (
                <p key={i}>{tr(para)}</p>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. Ingrediënten en herkomst */}
      {details.length > 0 && (
        <section className="mt-28 bg-cream">
          <div className="mx-auto grid max-w-[1600px] gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
            <h2 className="display text-5xl sm:text-6xl">
              {tr({ nl: "Ingrediënten en herkomst", en: "Ingredients and origin" })}
            </h2>
            <dl className="grid max-w-2xl gap-8 sm:grid-cols-2">
              {details.map((row) => (
                <div key={row.l.nl}>
                  <dt className="square-mark text-sm font-medium">{tr(row.l)}</dt>
                  <dd className="mt-2">{row.v && tr(row.v)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* 5. Gebruik en tip */}
      {(product.usage.length > 0 || product.tip) && (
        <section className="mx-auto mt-28 max-w-[1600px] px-4 sm:px-6">
          <h2 className="display mb-10 text-5xl sm:text-6xl">
            {tr({ nl: "Zo gebruik je het", en: "How to use it" })}
          </h2>
          <div className="grid gap-6 md:grid-cols-3">
            {product.usage.map((u, i) => (
              <div key={i} className="border border-border bg-card p-8">
                {u.title.nl && <h3 className="display text-3xl">{tr(u.title)}</h3>}
                {u.body.nl && <p className="mt-3 text-muted-foreground">{tr(u.body)}</p>}
              </div>
            ))}
            {product.tip && (
              <div className="bg-ink p-8 text-white">
                <p className="text-sm font-medium uppercase tracking-wider text-calendula">Tip</p>
                <p className="mt-3 text-lg">{tr(product.tip)}</p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 6. Veelgestelde vragen */}
      {product.faq.length > 0 && (
        <section className="mx-auto mt-28 grid max-w-[1600px] gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="display text-5xl sm:text-6xl">
            {tr({ nl: "Veelgestelde vragen", en: "Frequently asked questions" })}
          </h2>
          <Accordion type="single" collapsible className="max-w-2xl">
            {product.faq.map((item, i) => (
              <AccordionItem key={i} value={`faq-${i}`}>
                <AccordionTrigger className="text-left text-lg">{tr(item.q)}</AccordionTrigger>
                <AccordionContent className="text-base text-muted-foreground">
                  {tr(item.a)}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </section>
      )}

      {/* 7. Combineer met */}
      {others.length > 0 && (
        <section className="mx-auto mt-28 max-w-[1600px] px-4 sm:px-6">
          <h2 className="display mb-10 text-5xl sm:text-6xl">
            {tr({ nl: "Combineer met", en: "Pair with" })}
          </h2>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-12 lg:grid-cols-4">
            {others.map((p) => (
              <li key={p.slug}>
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 8. Beoordelingen: bewust niet getoond tot er echte reviews zijn */}

      {/* 9. Vaste balk op mobiel */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-border bg-paper/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-sm text-muted-foreground">{formatPrice(current.priceCents)}</p>
        </div>
        <button
          type="button"
          className="btn btn-dark disabled:opacity-50"
          disabled={soldOut}
          onClick={() => add(product.slug)}
        >
          {soldOut
            ? tr({ nl: "Uitverkocht", en: "Sold out" })
            : tr({ nl: "In winkelmand", en: "Add to cart" })}
        </button>
      </div>
    </article>
  );
}
