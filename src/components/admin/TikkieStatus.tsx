import type { TikkieState } from "@/lib/shop";

const dateFmt = new Intl.DateTimeFormat("nl-NL", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export function TikkieStatus({ state, until }: { state: TikkieState; until: string | null }) {
  const date = until ? dateFmt.format(new Date(`${until}T12:00:00`)) : null;
  const text = {
    missing: "Er is nog geen Tikkie ingesteld. Klanten zien nu alleen de overboeking.",
    ok: date ? `De Tikkie is geldig tot en met ${date}.` : "De Tikkie is ingesteld.",
    soon: `De Tikkie verloopt op ${date}. Maak op tijd een nieuwe aan.`,
    expired: `De Tikkie is verlopen (${date}). Klanten zien nu alleen de overboeking. Maak een nieuwe aan.`,
  }[state];
  const style = {
    missing: "border-oak bg-cream",
    ok: "border-brand bg-brand/10",
    soon: "border-calendula bg-calendula/20",
    expired: "border-destructive bg-destructive/5 text-destructive",
  }[state];
  return <p className={`border-l-4 px-4 py-3 text-sm font-semibold ${style}`}>{text}</p>;
}
