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
import {
  centsToInput,
  errorMessage,
  fetchMailSettings,
  parseEuro,
  saveMailSettings,
  saveShopSettings,
} from "@/lib/admin/api";
import { shopSettingsQuery, type ShopSettings } from "@/lib/shop";

export const Route = createFileRoute("/beheer/instellingen")({
  component: Instellingen,
});

function Instellingen() {
  const qc = useQueryClient();
  const query = useQuery({ ...shopSettingsQuery, staleTime: 0 });
  const [shipping, setShipping] = useState("");
  const [freeFrom, setFreeFrom] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!query.data) return;
    setShipping(centsToInput(query.data.shipping_cents));
    setFreeFrom(centsToInput(query.data.free_shipping_from_cents));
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

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const shippingCents = parseEuro(shipping || "0");
    if (shippingCents == null) next["shipping"] = "Vul een bedrag in, bijvoorbeeld 4,95.";
    const freeCents = freeFrom.trim() ? parseEuro(freeFrom) : null;
    if (freeFrom.trim() && (freeCents == null || freeCents <= 0))
      next["freeFrom"] = "Vul een bedrag in, of laat leeg voor nooit gratis.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save.mutate({
      shipping_cents: shippingCents ?? 0,
      free_shipping_from_cents: freeCents,
    });
  }

  return (
    <AdminPage
      title="Instellingen"
      description="Verzendkosten, mails en of bezoekers al kunnen bestellen."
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
          <p className="mt-2 text-sm text-muted-foreground">
            Klanten betalen via Mollie. Of het om test- of echte betalingen gaat, bepaalt de
            Mollie-sleutel in Supabase (test_… of live_…).
          </p>
          <button
            type="button"
            className={`${settings.ordering_enabled ? adminBtn.secondary : adminBtn.primary} mt-4`}
            disabled={save.isPending}
            onClick={() => save.mutate({ ordering_enabled: !settings.ordering_enabled })}
          >
            {settings.ordering_enabled ? "Bestellen uitzetten" : "Bestellen aanzetten"}
          </button>
        </Panel>

        <Panel title="Verzending">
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
            <button type="submit" className={adminBtn.primary} disabled={save.isPending}>
              Opslaan
            </button>
          </form>
        </Panel>

        <MailPanel />
        <UnpaidPanel settings={settings} />
      </div>
    </AdminPage>
  );
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Afzender en meldingsadres van de automatische mails. */
function MailPanel() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "mail-settings"], queryFn: fetchMailSettings });
  const [notify, setNotify] = useState("");
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!query.data) return;
    setNotify(query.data.notify_email ?? "");
    setFromName(query.data.from_name);
    setFromEmail(query.data.from_email);
    setReplyTo(query.data.reply_to ?? "");
  }, [query.data]);

  const save = useMutation({
    mutationFn: saveMailSettings,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "mail-settings"] });
      toast.success("Opgeslagen");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (notify.trim() && !EMAIL_RE.test(notify.trim()))
      next["notify"] = "Vul een geldig e-mailadres in.";
    if (!EMAIL_RE.test(fromEmail.trim())) next["fromEmail"] = "Vul een geldig e-mailadres in.";
    if (replyTo.trim() && !EMAIL_RE.test(replyTo.trim()))
      next["replyTo"] = "Vul een geldig e-mailadres in.";
    if (!fromName.trim()) next["fromName"] = "Vul een naam in.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save.mutate({
      notify_email: notify.trim().toLowerCase() || null,
      from_name: fromName.trim(),
      from_email: fromEmail.trim().toLowerCase(),
      reply_to: replyTo.trim().toLowerCase() || null,
    });
  }

  return (
    <Panel
      title="Automatische mails"
      description="Klanten krijgen een mail bij hun bestelling, als de betaling binnen is, als het pakket onderweg is en als een bestelling vervalt. Jij krijgt een melding bij elke nieuwe bestelling."
    >
      {query.isPending ? (
        <Loading />
      ) : query.error ? (
        <ErrorNote>{errorMessage(query.error)}</ErrorNote>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <Field
            label="Melding van nieuwe bestellingen naar"
            htmlFor="m-notify"
            hint="Leeg = geen melding."
            error={errors["notify"]}
          >
            <input
              id="m-notify"
              type="email"
              value={notify}
              onChange={(e) => setNotify(e.target.value)}
              className={inputClass}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Naam afzender" htmlFor="m-name" error={errors["fromName"]}>
              <input
                id="m-name"
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field
              label="Afzenderadres"
              htmlFor="m-from"
              hint="Moet een adres op anetkruiden.nl zijn."
              error={errors["fromEmail"]}
            >
              <input
                id="m-from"
                type="email"
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field
            label="Antwoorden gaan naar"
            htmlFor="m-reply"
            hint="Leeg = het afzenderadres."
            error={errors["replyTo"]}
          >
            <input
              id="m-reply"
              type="email"
              value={replyTo}
              onChange={(e) => setReplyTo(e.target.value)}
              className={inputClass}
            />
          </Field>
          <button type="submit" className={adminBtn.primary} disabled={save.isPending}>
            Opslaan
          </button>
        </form>
      )}
    </Panel>
  );
}

/** Herinneren en automatisch annuleren van onbetaalde bestellingen, en de Turnstile-sitekey. */
function UnpaidPanel({ settings }: { settings: ShopSettings }) {
  const qc = useQueryClient();
  const [remind, setRemind] = useState("");
  const [cancel, setCancel] = useState("");
  const [siteKey, setSiteKey] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    setRemind(settings.unpaid_reminder_days?.toString() ?? "");
    setCancel(settings.unpaid_cancel_days?.toString() ?? "");
    setSiteKey(settings.turnstile_site_key ?? "");
  }, [settings]);

  const save = useMutation({
    mutationFn: saveShopSettings,
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["shop-settings"] });
      toast.success("Opgeslagen");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const days = (value: string) => {
    if (!value.trim()) return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 1 && n <= 60 ? n : Number.NaN;
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    const r = days(remind);
    const c = days(cancel);
    if (Number.isNaN(r)) next["remind"] = "Vul 1 tot 60 dagen in, of laat leeg.";
    if (Number.isNaN(c)) next["cancel"] = "Vul 1 tot 60 dagen in, of laat leeg.";
    if (r != null && c != null && !Number.isNaN(r) && !Number.isNaN(c) && r >= c)
      next["remind"] = "De herinnering moet eerder komen dan het annuleren.";
    if (siteKey.trim() && !/^[0-9A-Za-z_-]{10,100}$/.test(siteKey.trim()))
      next["siteKey"] = "Dit lijkt geen sitekey van Turnstile.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save.mutate({
      unpaid_reminder_days: r,
      unpaid_cancel_days: c,
      turnstile_site_key: siteKey.trim() || null,
    });
  }

  return (
    <Panel
      title="Onbetaalde bestellingen"
      description="Een bestelling houdt de voorraad vast tot hij betaald of geannuleerd is. Na het annuleren komt de voorraad vanzelf terug."
    >
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Herinnering na (dagen)"
            htmlFor="u-remind"
            hint="Leeg = geen herinnering."
            error={errors["remind"]}
          >
            <input
              id="u-remind"
              inputMode="numeric"
              value={remind}
              onChange={(e) => setRemind(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field
            label="Annuleren na (dagen)"
            htmlFor="u-cancel"
            hint="Leeg = nooit automatisch."
            error={errors["cancel"]}
          >
            <input
              id="u-cancel"
              inputMode="numeric"
              value={cancel}
              onChange={(e) => setCancel(e.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field
          label="Turnstile-sitekey (Cloudflare)"
          htmlFor="u-turnstile"
          hint="Controle tegen nepbestellingen bij afrekenen. Leeg = uit."
          error={errors["siteKey"]}
        >
          <input
            id="u-turnstile"
            value={siteKey}
            onChange={(e) => setSiteKey(e.target.value)}
            className={inputClass}
          />
        </Field>
        <button type="submit" className={adminBtn.primary} disabled={save.isPending}>
          Opslaan
        </button>
      </form>
    </Panel>
  );
}
