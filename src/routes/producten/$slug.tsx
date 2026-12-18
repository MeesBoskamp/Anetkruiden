import { createFileRoute, notFound } from "@tanstack/react-router";

import { ProductPageView } from "@/components/site/ProductPageView";
import { catalogQuery, findProduct, isSoldOut, useCatalog } from "@/lib/catalog";
import {
  absoluteUrl,
  jsonLd,
  metaDescription,
  pageHead,
  returnPolicyJsonLd,
  shippingDetailsJsonLd,
  SITE_URL,
} from "@/lib/seo";
import { shippingFor, shopSettingsQuery, type ShopSettings } from "@/lib/shop";

export const Route = createFileRoute("/producten/$slug")({
  loader: async ({ params, context }) => {
    const catalog = await context.queryClient.ensureQueryData(catalogQuery);
    const product = findProduct(catalog.products, params.slug);
    if (!product) throw notFound();
    // Verzendkosten voor Google; lukt dat niet, dan laat de pagina ze gewoon weg.
    const settings: ShopSettings | null = await context.queryClient
      .ensureQueryData(shopSettingsQuery)
      .catch(() => null);
    return { product, settings };
  },
  head: ({ loaderData }) => {
    const product = loaderData?.product;
    if (!product) return {};
    const settings = loaderData?.settings;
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
            ...(settings
              ? { shippingDetails: shippingDetailsJsonLd(shippingFor(product.priceCents, settings)) }
              : {}),
            hasMerchantReturnPolicy: returnPolicyJsonLd,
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

function ProductPage() {
  const { product: loaded } = Route.useLoaderData();
  const catalog = useCatalog();
  // Actuele gegevens (bijv. voorraad) uit de catalogus; de loader-versie als terugval.
  const product = findProduct(catalog, loaded.slug) ?? loaded;
  const others = catalog.filter((p) => p.slug !== product.slug);
  return <ProductPageView product={product} others={others} />;
}
