import { Link } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

import { AddToCart } from "@/components/site/AddToCart";
import { BagAnimation } from "@/components/site/BagAnimation";
import { ProductCard } from "@/components/site/ProductCard";
import { ProductMedia } from "@/components/site/ProductMedia";
import { ProductLabels, ProductPrice } from "@/components/site/ProductPrice";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { Product } from "@/content/products";
import { isSoldOut } from "@/lib/catalog";
import { formatPrice } from "@/lib/format";
import { useCart } from "@/lib/cart";
import { useTr } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** De blokken van een productpagina, van boven naar beneden. Het beheer gebruikt dezelfde indeling. */
export const PRODUCT_SECTIONS = [
  { id: "media", label: "Foto's en animatie" },
  { id: "kop", label: "Naam, prijs en beschrijving" },
  { id: "kenmerken", label: "Kenmerken" },
  { id: "verhaal", label: "Het verhaal van dit product" },
  { id: "inhoud", label: "Inhoud van het pakket" },
  { id: "achtergrond", label: "Achtergrond (donker blok)" },
  { id: "details", label: "Ingrediënten en herkomst" },
  { id: "gebruik", label: "Zo gebruik je het en tip" },
  { id: "faq", label: "Veelgestelde vragen" },
] as const;

export type ProductSectionId = (typeof PRODUCT_SECTIONS)[number]["id"];

/** Alleen in het beheer: blokken zijn aanklikbaar en lege blokken zijn als stippellijn zichtbaar. */
export type ProductEditMode = {
  active: ProductSectionId | null;
  onSelect: (id: ProductSectionId) => void;
};

const FACT_COLS = {
  1: "md:grid-cols-1",
  2: "md:grid-cols-2",
  3: "md:grid-cols-3",
  4: "md:grid-cols-4",
} as const;

const sectionLabel = (id: ProductSectionId) => PRODUCT_SECTIONS.find((s) => s.id === id)!.label;

/**
 * Een blok van de productpagina. Op de website gewoon de inhoud (of niets als het blok leeg is);
 * in het beheer een klikbaar vlak met een kader, en een stippelvlak als het blok nog leeg is.
 */
function Block({
  id,
  edit,
  empty = false,
  className,
  emptyClassName,
  children,
}: {
  id: ProductSectionId;
  edit: ProductEditMode | undefined;
  empty?: boolean;
  className?: string | undefined;
  /** Afstand en breedte voor het stippelvlak van een leeg blok. */
  emptyClassName?: string;
  children: ReactNode;
}) {
  if (!edit) {
    if (empty) return null;
    return className ? <div className={className}>{children}</div> : <>{children}</>;
  }
  const active = edit.active === id;
  const select = (e: MouseEvent) => {
    // In het voorbeeld doen links en knoppen niets: een klik kiest het blok om te bewerken.
    e.preventDefault();
    e.stopPropagation();
    edit.onSelect(id);
  };
  if (empty) {
    return (
      <div className={cn("mx-auto max-w-[1600px] px-4 sm:px-6", emptyClassName ?? "mt-28")}>
        <button
          type="button"
          data-section={id}
          onClickCapture={select}
          className={cn(
            "flex w-full items-center justify-center border-2 border-dashed px-6 py-10 text-2xl transition-colors",
            active
              ? "border-brand-deep bg-calendula/10 text-brand-deep"
              : "border-border text-muted-foreground hover:border-brand-deep hover:text-brand-deep",
          )}
        >
          + {sectionLabel(id)} (leeg, niet op de website)
        </button>
      </div>
    );
  }
  return (
    <div
      data-section={id}
      onClickCapture={select}
      className={cn(
        "group/block relative cursor-pointer outline-offset-4 transition-[outline-color]",
        active
          ? "outline-4 outline-brand-deep outline"
          : "outline-2 outline-transparent outline hover:outline-brand-deep/50",
        className,
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute left-0 top-0 z-10 -translate-y-full bg-brand-deep px-3 py-1 text-base font-semibold text-white",
          active ? "opacity-100" : "opacity-0 group-hover/block:opacity-100",
        )}
      >
        {sectionLabel(id)}
      </span>
      {children}
    </div>
  );
}

/** De volledige productpagina. Wordt op de website gebruikt en als voorbeeld in het beheer. */
export function ProductPageView({
  product,
  others,
  edit,
}: {
  product: Product;
  others: Product[];
  edit?: ProductEditMode;
}) {
  const tr = useTr();
  const { add } = useCart();
  const name = tr(product.name);
  const soldOut = isSoldOut(product);
  const details = [
    { l: { nl: "Ingrediënten", en: "Ingredients" }, v: product.ingredients },
    { l: { nl: "Allergenen", en: "Allergens" }, v: product.allergens },
    { l: { nl: "Herkomst", en: "Origin" }, v: product.origin },
    { l: { nl: "Bewaren", en: "Storage" }, v: product.storage },
    { l: { nl: "Verpakking", en: "Packaging" }, v: product.packaging },
  ].filter((row) => row.v);

  return (
    <article className={edit ? "pb-24 pt-2" : "pb-24 lg:pb-0"}>
      {/* 1. Hero */}
      <section className="mx-auto grid max-w-[1600px] gap-10 px-4 pt-8 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:pt-14">
        <Block
          id="media"
          edit={edit}
          className={product.animation ? undefined : "lg:sticky lg:top-24 lg:self-start"}
        >
          {product.animation ? (
            // Met animatie: de zak bovenaan, alle productfoto's eronder.
            <div>
              <BagAnimation
                kind={product.animation.kind}
                labels={product.animation.labels}
                className="aspect-[4/5] bg-cream sm:aspect-square"
              />
              {product.images && product.images.length > 0 && (
                <div
                  className={`mt-3 grid gap-3 ${product.images.length > 1 ? "grid-cols-2" : ""}`}
                >
                  {product.images.map((_, i) => (
                    <div key={i} className="aspect-square bg-cream">
                      <ProductMedia product={product} image={i} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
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
        </Block>
        <Block
          id="kop"
          edit={edit}
          className={`flex flex-col justify-center gap-6 py-4 lg:py-16 ${product.animation ? "lg:sticky lg:top-24 lg:self-start" : ""}`}
        >
          <nav aria-label="Broodkruimels" className="text-sm text-muted-foreground">
            <Link to="/shop" className="hover:underline">
              Shop
            </Link>
            <span className="mx-2">/</span>
            <span>{name}</span>
          </nav>
          <ProductLabels product={product} />
          <h1 className="display text-5xl sm:text-6xl xl:text-7xl [overflow-wrap:anywhere]">
            {name}
          </h1>
          {product.tagline ? (
            <p className="text-xl">{tr(product.tagline)}</p>
          ) : (
            edit && (
              <p className="border border-dashed border-border px-2 text-xl text-muted-foreground">
                Ondertitel (leeg)
              </p>
            )
          )}
          <p className="text-muted-foreground">{tr(product.short)}</p>
          <ProductPrice product={product} className="text-2xl" />
          <div className="max-w-md">
            <AddToCart product={product} />
            <p className="mt-3 text-sm text-muted-foreground">
              {tr({
                nl: "Verzending binnen Nederland. Bestellen is nog niet mogelijk: de webshop is in opbouw.",
                en: "Shipping within the Netherlands. Ordering is not yet possible: the shop is under construction.",
              })}
            </p>
          </div>
        </Block>
      </section>

      {/* 2. Kerngetallen */}
      <Block id="kenmerken" edit={edit} empty={product.facts.length === 0} emptyClassName="mt-20">
        <section
          aria-label={tr({ nl: "Kerngegevens", en: "Key facts" })}
          className="mx-auto mt-20 max-w-[1600px] px-4 sm:px-6"
        >
          <dl
            className={`grid grid-cols-2 border-y border-ink ${FACT_COLS[Math.min(Math.max(product.facts.length, 1), 4) as 1 | 2 | 3 | 4]}`}
          >
            {product.facts.map((f, i) => (
              <div key={i} className="border-border p-6 md:border-r md:last:border-r-0">
                <dt className="text-sm text-muted-foreground">{tr(f.label)}</dt>
                <dd className="display mt-1 text-3xl">{tr(f.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      </Block>

      {/* 3. Verhaal */}
      <Block id="verhaal" edit={edit} empty={product.story.length === 0}>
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
      </Block>

      {/* 3b. Inhoud van het pakket */}
      <Block id="inhoud" edit={edit} empty={!product.contents || product.contents.length === 0}>
        <section className="mx-auto mt-28 grid max-w-[1600px] gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="display text-5xl sm:text-6xl">
            {tr({ nl: "Inhoud van het pakket", en: "What's in the kit" })}
          </h2>
          <ul className="max-w-2xl border-t border-ink">
            {(product.contents ?? []).map((c, i) => (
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
      </Block>

      {/* 3c. Over het hoofdingrediënt */}
      <Block id="achtergrond" edit={edit} empty={!product.about}>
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
      </Block>

      {/* 4. Ingrediënten en herkomst */}
      <Block id="details" edit={edit} empty={details.length === 0}>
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
      </Block>

      {/* 5. Gebruik en tip */}
      <Block id="gebruik" edit={edit} empty={product.usage.length === 0 && !product.tip}>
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
      </Block>

      {/* 6. Veelgestelde vragen */}
      <Block id="faq" edit={edit} empty={product.faq.length === 0}>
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
      </Block>

      {/* 7. Combineer met: vult zichzelf met de andere producten */}
      {others.length > 0 && (
        <section
          className={cn(
            "mx-auto mt-28 max-w-[1600px] px-4 sm:px-6",
            edit && "pointer-events-none opacity-50",
          )}
        >
          {edit && (
            <p className="mb-4 text-base font-semibold text-muted-foreground">
              Vult zich automatisch met je andere producten
            </p>
          )}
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

      {/* 9. Vaste balk op mobiel (niet in het voorbeeld in het beheer) */}
      {!edit && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-border bg-paper/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="text-sm text-muted-foreground">{formatPrice(product.priceCents)}</p>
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
      )}
    </article>
  );
}
