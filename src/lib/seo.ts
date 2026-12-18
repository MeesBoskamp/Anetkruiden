/**
 * Zoekmachine-instellingen (SEO) op één plek.
 * Elke openbare pagina gebruikt `pageHead()` voor titel, beschrijving, canonical-URL en Open Graph.
 */

/** Het enige adres waaronder de site in Google moet staan (zonder www, zonder slash aan het eind). */
export const SITE_URL = "https://anetkruiden.nl";

/** Standaard deelafbeelding (1200 × 630) voor WhatsApp, Facebook en andere previews. */
export const DEFAULT_OG_IMAGE = "/images/og-anet.jpg";

export const DEFAULT_DESCRIPTION =
  "ANET: kruidenthee en DIY-pakketten, gemaakt met kruiden uit mijn eigen kruidentuin in het Naardermeer.";

/** Maakt van een pad of URL een volledige URL op anetkruiden.nl. */
export function absoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const path = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return path === "/" ? `${SITE_URL}/` : `${SITE_URL}${path}`;
}

type PageHeadInput = {
  title: string;
  description: string;
  /** Pad van de pagina, bijvoorbeeld "/shop". */
  path: string;
  image?: string | undefined;
  imageAlt?: string | undefined;
  type?: "website" | "product" | "article";
  /** true = niet in Google (bijv. voorbeeldproducten). */
  noindex?: boolean | undefined;
};

/** Meta-tags en links voor de `head` van een route. */
export function pageHead({
  title,
  description,
  path,
  image,
  imageAlt,
  type = "website",
  noindex,
}: PageHeadInput) {
  const url = absoluteUrl(path);
  const img = absoluteUrl(image ?? DEFAULT_OG_IMAGE);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      ...(noindex ? [{ name: "robots", content: "noindex, follow" }] : []),
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:type", content: type },
      { property: "og:image", content: img },
      ...(imageAlt ? [{ property: "og:image:alt", content: imageAlt }] : []),
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: img },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/** Maakt van een (lange) tekst een nette meta-beschrijving van maximaal ~160 tekens. */
export function metaDescription(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[\s,.;:]+$/, "")}…`;
}

/** JSON-LD als script-tag voor de `head` van een route. */
export function jsonLd(data: unknown) {
  return {
    type: "application/ld+json",
    // "<" escapen, zodat tekst uit de database het script-blok nooit kan afsluiten.
    children: JSON.stringify(data).replace(/</g, "\\u003c"),
  };
}

/** Wie er achter de site zit: helpt Google de merknaam en het logo te koppelen. */
export const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "OnlineStore",
  "@id": `${SITE_URL}/#organization`,
  name: "ANET",
  alternateName: "Anetkruiden",
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/apple-touch-icon.png`,
  image: absoluteUrl(DEFAULT_OG_IMAGE),
  description: DEFAULT_DESCRIPTION,
  areaServed: { "@type": "Country", name: "NL" },
};

export const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE_URL}/#website`,
  name: "ANET",
  alternateName: "Anetkruiden",
  url: `${SITE_URL}/`,
  inLanguage: "nl-NL",
  publisher: { "@id": `${SITE_URL}/#organization` },
};

/** Openbare pagina's met vaste URL, voor de sitemap. */
export const STATIC_PAGES = [
  "/",
  "/shop",
  "/over-ons",
  "/contact",
  "/verzending-en-retour",
  "/algemene-voorwaarden",
  "/privacy",
];

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type SitemapProduct = {
  slug: string;
  name: { nl: string };
  updatedAt?: string | undefined;
  images?: { src: string }[] | undefined;
};

/**
 * Bouwt sitemap.xml: vaste pagina's plus producten, met de wijzigingsdatum (lastmod) en de
 * productfoto's (voor Google Afbeeldingen). Google negeert priority en changefreq, die laten we weg.
 */
export function buildSitemap(products: SitemapProduct[]): string {
  const dates = products
    .map((p) => p.updatedAt)
    .filter((d): d is string => !!d)
    .sort();
  const newest = dates.length ? dates[dates.length - 1]!.slice(0, 10) : undefined;
  const entry = (loc: string, lastmod?: string, images: string[] = []) =>
    [
      "  <url>",
      `    <loc>${xmlEscape(absoluteUrl(loc))}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      ...images.map(
        (src) =>
          `    <image:image><image:loc>${xmlEscape(absoluteUrl(src))}</image:loc></image:image>`,
      ),
      "  </url>",
    ].join("\n");
  const urls = [
    // Home en shop tonen de producten, dus die veranderen mee met het nieuwste product.
    ...STATIC_PAGES.map((path) =>
      entry(path, path === "/" || path === "/shop" ? newest : undefined),
    ),
    ...products.map((p) =>
      entry(
        `/producten/${encodeURIComponent(p.slug)}`,
        p.updatedAt?.slice(0, 10),
        (p.images ?? []).map((im) => im.src),
      ),
    ),
  ].join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`;
}

/**
 * Retourbeleid voor Google (Merchant listings), gelijk aan /verzending-en-retour:
 * 14 dagen, alleen Nederland, terugsturen per post op kosten van de klant.
 */
export const returnPolicyJsonLd = {
  "@type": "MerchantReturnPolicy",
  applicableCountry: "NL",
  returnPolicyCountry: "NL",
  returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
  merchantReturnDays: 14,
  returnMethod: "https://schema.org/ReturnByMail",
  returnFees: "https://schema.org/ReturnShippingFees",
  merchantReturnLink: absoluteUrl("/verzending-en-retour"),
};

/**
 * Verzendgegevens voor één stuk van een product (Merchant listings): de verzendkosten die de
 * klant bij afrekenen ziet als dit product alleen in de mand ligt. Alleen binnen Nederland.
 */
export function shippingDetailsJsonLd(shippingCents: number) {
  return {
    "@type": "OfferShippingDetails",
    shippingRate: {
      "@type": "MonetaryAmount",
      value: (shippingCents / 100).toFixed(2),
      currency: "EUR",
    },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "NL" },
  };
}
