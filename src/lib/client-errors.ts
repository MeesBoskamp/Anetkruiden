/**
 * Fouten in de browser van bezoekers doorsturen naar de server (/api/fout), zodat ze in de
 * logboeken van Cloudflare Workers terechtkomen. Zonder dit zien we alleen fouten in de
 * Lovable-preview. Er gaan geen persoonsgegevens mee: alleen de melding, de pagina en de browser.
 */
const MAX_PER_PAGE = 5;
let sent = 0;
let installed = false;

export function reportClientError(error: unknown, source: string) {
  if (typeof window === "undefined" || sent >= MAX_PER_PAGE) return;
  const message =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? "onbekend");
  // Fouten van browserextensies en scripts van anderen negeren.
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  if (/chrome-extension:|moz-extension:|safari-extension:/.test(stack)) return;
  sent++;
  const body = JSON.stringify({
    source,
    message: message.slice(0, 500),
    stack: stack.slice(0, 2000),
    // Alleen het pad: de bestelpagina bevat een geheime code.
    path: window.location.pathname.replace(/\/bestelling\/[^/]+/, "/bestelling/…"),
    userAgent: navigator.userAgent.slice(0, 200),
  });
  try {
    if (!navigator.sendBeacon?.("/api/fout", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/fout", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {
    /* melden mag nooit zelf een fout geven */
  }
}

export function installClientErrorReporting() {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  window.addEventListener("error", (event) => {
    if (event.filename && !event.filename.startsWith(window.location.origin)) return;
    reportClientError(event.error ?? event.message, "onerror");
  });
  window.addEventListener("unhandledrejection", (event) => {
    reportClientError(event.reason, "unhandledrejection");
  });
}
