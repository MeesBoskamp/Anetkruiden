import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import {
  AdminPage,
  adminBtn,
  ErrorNote,
  Field,
  inputClass,
  Loading,
  Panel,
} from "@/components/admin/ui";
import { centsToInput, errorMessage, parseEuro, saveShopSettings } from "@/lib/admin/api";
import { TikkieStatus } from "@/components/admin/TikkieStatus";
import { formatIban, isTikkieUrl, shopSettingsQuery, tikkieState } from "@/lib/shop";

export const Route = createFileRoute("/beheer/instellingen")({
  component: Instellingen,
});

function Instellingen() {
  const qc = useQueryClient();
  const query = useQuery({ ...shopSettingsQuery, staleTime: 0 });
  const [shipping, setShipping] = useState("");
  const [freeFrom, setFreeFrom] = useState("");
  const [iban, setIban] = useState("");
  const [name, setName] = useState("");
  const [tikkie, setTikkie] = useState("");
  const [tikkieUntil, setTikkieUntil] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!query.data) return;
    setShipping(centsToInput(query.data.shipping_cents));
    setFreeFrom(centsToInput(query.data.free_shipping_from_cents));
    setIban(query.data.iban ? formatIban(query.data.iban) : "");
    setName(query.data.account_name ?? "");
    setTikkie(query.data.tikkie_url ?? "");
    setTikkieUntil(query.data.tikkie_valid_until ?? "");
  }, [query.data]);

  const save = useMutation({
    mutationFn: saveShopSettings,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop-settings"] });
      toast.success("Opgeslagen");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (query.isPending) return <Loading />;
  if (query.error) {
    return (
      <AdminPage title="Instellingen">
        <ErrorNote>{errorMessage(query.error)}</ErrorNote>
      </AdminPage>
    );
  }
  const settings = query.data;
  const ready = Boolean(settings.iban && settings.account_name);

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const shippingCents = parseEuro(shipping || "0");
    if (shippingCents == null) next["shipping"] = "Vul een bedrag in, bijvoorbeeld 4,95.";
    const freeCents = freeFrom.trim() ? parseEuro(freeFrom) : null;
    if (freeFrom.trim() && (freeCents == null || freeCents <= 0))
      next["freeFrom"] = "Vul een bedrag in, of laat leeg voor nooit gratis.";
    const cleanIban = iban.replace(/\s+/g, "").toUpperCase();
    if (cleanIban && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(cleanIban))
      next["iban"] = "Dit lijkt geen geldig IBAN.";
    if (tikkie.trim() && !isTikkieUrl(tikkie))
      next["tikkie"] = "Plak de link uit Tikkie, die begint met https://tikkie.me/";
    if (tikkie.trim() && !tikkieUntil)
      next["tikkieUntil"] = "Vul in tot wanneer de Tikkie geldig is.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save.mutate({
      tikkie_url: tikkie.trim() || null,
      tikkie_valid_until: tikkie.trim() ? tikkieUntil : null,
      shipping_cents: shippingCents ?? 0,
      free_shipping_from_cents: freeCents,
      iban: cleanIban || null,
      account_name: name.trim() || null,
    });
  }

  return (
    <AdminPage
      title="Instellingen"
      description="Verzendkosten, betaalgegevens en of bezoekers al kunnen bestellen."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Bestellen" description="Zet dit pas aan als alles klaarstaat.">
          <p className="text-sm">
            Status:{" "}
            <strong>
              {settings.ordering_enabled ? "bestellen staat aan" : "bestellen staat uit"}
            </strong>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Staat het uit, dan is de knop Afrekenen op de website grijs. Als beheerder kun je via
            /afrekenen wel een proefbestelling plaatsen (zet die daarna op geannuleerd of verwijder
            hem).
          </p>
          {!ready && !settings.ordering_enabled && (
            <p className="mt-3 text-sm font-semibold text-destructive">
              Vul eerst IBAN en tenaamstelling in.
            </p>
          )}
          <button
            type="button"
            className={`${settings.ordering_enabled ? adminBtn.secondary : adminBtn.primary} mt-4`}
            disabled={save.isPending || (!ready && !settings.ordering_enabled)}
            onClick={() => save.mutate({ ordering_enabled: !settings.ordering_enabled })}
          >
            {settings.ordering_enabled ? "Bestellen uitzetten" : "Bestellen aanzetten"}
          </button>
        </Panel>

        <Panel title="Verzending en betaling">
          <form className="space-y-4" onSubmit={submit}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Verzendkosten (€)" htmlFor="s-ship" error={errors["shipping"]}>
                <input
                  id="s-ship"
                  inputMode="decimal"
                  value={shipping}
                  onChange={(e) => setShipping(e.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field
                label="Gratis verzending vanaf (€)"
                htmlFor="s-free"
                hint="Leeg = nooit gratis."
                error={errors["freeFrom"]}
              >
                <input
                  id="s-free"
                  inputMode="decimal"
                  value={freeFrom}
                  onChange={(e) => setFreeFrom(e.target.value)}
                  className={inputClass}
                />
              </Field>
            </div>
            <Field
              label="IBAN voor overboekingen"
              htmlFor="s-iban"
              hint="Klanten zien dit na het bestellen."
              error={errors["iban"]}
            >
              <input
                id="s-iban"
                value={iban}
                onChange={(e) => setIban(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Ten name van" htmlFor="s-name">
              <input
                id="s-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <button type="submit" className={adminBtn.primary} disabled={save.isPending}>
              Opslaan
            </button>
          </form>
        </Panel>

        <Panel
          title="Tikkie"
          description="Eén Tikkie met open bedrag voor alle bestellingen. Klanten zien hem na het bestellen, met een QR-code."
          className="lg:col-span-2"
        >
          <TikkieStatus state={tikkieState(settings)} until={settings.tikkie_valid_until} />
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm">
            <li>
              Maak in de app Tikkie Zakelijk een nieuwe Tikkie zonder vast bedrag (open bedrag).
            </li>
            <li>Kies dat hij door meerdere mensen betaald kan worden.</li>
            <li>
              Omschrijving bijvoorbeeld: <strong>Bestelling ANET</strong> (maximaal 35 tekens).
            </li>
            <li>Kies de geldigheidsdatum zo ver mogelijk vooruit en vul die hieronder in.</li>
            <li>Kopieer de link en plak hem hieronder. Klik op Opslaan.</li>
          </ol>
          <form
            className="mt-5 grid gap-4 sm:grid-cols-[2fr_1fr_auto] sm:items-start"
            onSubmit={submit}
          >
            <Field label="Tikkie-link" htmlFor="s-tikkie" error={errors["tikkie"]}>
              <input
                id="s-tikkie"
                placeholder="https://tikkie.me/pay/…"
                value={tikkie}
                onChange={(e) => setTikkie(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Geldig tot en met" htmlFor="s-until" error={errors["tikkieUntil"]}>
              <input
                id="s-until"
                type="date"
                value={tikkieUntil}
                onChange={(e) => setTikkieUntil(e.target.value)}
                className={inputClass}
              />
            </Field>
            <button
              type="submit"
              className={`${adminBtn.primary} sm:mt-7`}
              disabled={save.isPending}
            >
              Opslaan
            </button>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Is de Tikkie verlopen of leeg, dan zien klanten alleen de overboeking. Er gaat dus geen
            bestelling mis.
          </p>
        </Panel>
      </div>
    </AdminPage>
  );
}
