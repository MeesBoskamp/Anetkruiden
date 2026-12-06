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
export const STATIC_PAGES: { path: string; priority: string; changefreq: string }[] = [
  { path: "/", priority: "1.0", changefreq: "weekly" },
  { path: "/shop", priority: "0.9", changefreq: "weekly" },
  { path: "/over-ons", priority: "0.7", changefreq: "monthly" },
  { path: "/faq", priority: "0.5", changefreq: "monthly" },
  { path: "/contact", priority: "0.5", changefreq: "yearly" },
  { path: "/verzending-en-retour", priority: "0.4", changefreq: "yearly" },
  { path: "/algemene-voorwaarden", priority: "0.2", changefreq: "yearly" },
  { path: "/privacy", priority: "0.2", changefreq: "yearly" },
];

const xmlEscape = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Bouwt sitemap.xml uit de vaste pagina's en de productslugs. */
export function buildSitemap(products: { slug: string }[]): string {
  const entries = [
    ...STATIC_PAGES,
    ...products.map((p) => ({
      path: `/producten/${encodeURIComponent(p.slug)}`,
      priority: "0.8",
      changefreq: "weekly",
    })),
  ];
  const urls = entries
    .map(
      (e) =>
        `  <url>\n    <loc>${xmlEscape(absoluteUrl(e.path))}</loc>\n    <changefreq>${e.changefreq}</changefreq>\n    <priority>${e.priority}</priority>\n  </url>`,
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
