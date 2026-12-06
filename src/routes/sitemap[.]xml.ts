import { createFileRoute } from "@tanstack/react-router";

import { fetchCatalog } from "@/lib/catalog";
import { buildSitemap } from "@/lib/seo";

// https://anetkruiden.nl/sitemap.xml: alle openbare pagina's plus de zichtbare producten uit het beheer.
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const { products } = await fetchCatalog();
        return new Response(buildSitemap(products), {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
