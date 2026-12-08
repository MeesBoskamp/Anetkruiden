// Publieke, niet-geheime Mollie-configuratie. De testkoppeling zelf staat in de serveromgeving.
export const MOLLIE_TEST_MODE = true;

const PROJECT_ID = "910e06c7-cdd2-463a-9cad-82b49afb1d34";
const DEV_URL = `https://project--${PROJECT_ID}-dev.lovable.app`;
const PUBLISHED_URL = "https://anetkruiden.nl";
const APP_HOSTS = ["anetkruiden.nl", "www.anetkruiden.nl"];

/** Tijdens de testfase komt de webhook op de stabiele preview binnen; live betalingen staan uit. */
export function mollieWebhookUrl(): string {
  return `${DEV_URL}/api/public/mollie-webhook`;
}

/** Alleen een echte winkelhost of localhost tijdens ontwikkelen mag als terugkeeradres dienen. */
export function mollieReturnOrigin(browserOrigin: string): string {
  if (!URL.canParse(browserOrigin)) return PUBLISHED_URL;
  const { protocol, hostname, origin } = new URL(browserOrigin);
  if (protocol === "http:" && (hostname === "localhost" || hostname === "127.0.0.1")) {
    return origin;
  }
  const previewHost = new RegExp(
    `^id-preview(-[a-z0-9]+)?--${PROJECT_ID}(\\.[a-z0-9-]+)?\\.lovable\\.app$`,
  );
  const ownHost = previewHost.test(hostname) || APP_HOSTS.includes(hostname);
  return protocol === "https:" && ownHost ? origin : PUBLISHED_URL;
}
