import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { SiteLayout } from "@/components/site/SiteLayout";
import { CartProvider } from "@/lib/cart";
import { catalogQuery } from "@/lib/catalog";
import { LanguageProvider } from "@/lib/i18n";
import {
  absoluteUrl,
  DEFAULT_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  jsonLd,
  organizationJsonLd,
  websiteJsonLd,
} from "@/lib/seo";
import { installClientErrorReporting, reportClientError } from "../lib/client-errors";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 pt-[72px]">
      <div className="max-w-md text-center">
        <p className="display text-8xl text-brand-deep">404</p>
        <h1 className="display mt-4 text-3xl">Pagina niet gevonden</h1>
        <p className="mt-3 text-muted-foreground">
          Deze pagina bestaat niet of is verplaatst. / This page does not exist or has moved.
        </p>
        <div className="mt-8">
          <Link to="/" className="btn btn-dark">
            Terug naar home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
    reportClientError(error, "error_component");
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // De productcatalogus (uit de database) is op elke pagina nodig: menu, winkelmand, footer.
  loader: async ({ context }) => ({
    catalog: await context.queryClient.ensureQueryData(catalogQuery),
  }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "ANET | Kruidenthee en DIY-pakketten" },
      { name: "description", content: DEFAULT_DESCRIPTION },
      { name: "theme-color", content: "#0F1A14" },
      { property: "og:site_name", content: "ANET" },
      { property: "og:locale", content: "nl_NL" },
      { property: "og:title", content: "ANET | Kruidenthee en DIY-pakketten" },
      { property: "og:description", content: DEFAULT_DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:image", content: absoluteUrl(DEFAULT_OG_IMAGE) },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    scripts: [jsonLd(organizationJsonLd), jsonLd(websiteJsonLd)],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="nl">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => installClientErrorReporting(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <CartProvider>
          <SiteLayout>
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
          </SiteLayout>
        </CartProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
